"""
WebRTC Видео Хүлээн Авагч Модуль (aiortc).

Үүрэг:
  1. Утасны хөтөчөөс ирсэн WebRTC SDP offer-ийг хүлээн авч answer буцаана.
  2. Зөвхөн видео урсгалыг (`track.kind == "video"`) хүлээн авч, дууг (`audio`) хаана.
  3. Хүлээн авсан кадруудыг RAM дүүрэхээс сэргийлэн дээд тал нь 5 секунд (25 кадр) хадгална.
  4. Кадруудыг AI шинжилгээний pipeline болон Streamlit live preview руу дамжуулна.
"""

from __future__ import annotations

import asyncio
from collections import deque
import io
import os
import threading
import time
from typing import Any, Awaitable, Callable, Deque, Dict, List, Optional, Tuple

try:
    from aiortc import RTCIceServer, RTCConfiguration, RTCPeerConnection, RTCSessionDescription  # type: ignore
    from aiortc.sdp import candidate_from_sdp  # type: ignore

    AIORTC_AVAILABLE = True
except ImportError:  # pragma: no cover
    RTCIceServer = None  # type: ignore
    RTCConfiguration = None  # type: ignore
    RTCPeerConnection = None  # type: ignore
    RTCSessionDescription = None  # type: ignore
    candidate_from_sdp = None  # type: ignore
    AIORTC_AVAILABLE = False

try:
    import numpy as np  # type: ignore
    from PIL import Image  # type: ignore

    IMAGING_AVAILABLE = True
except ImportError:  # pragma: no cover
    np = None  # type: ignore
    Image = None  # type: ignore
    IMAGING_AVAILABLE = False


# STUN / TURN сүлжээний тохиргоо (өөр сүлжээнээс холбогдоход шаардлагатай)
DEFAULT_STUN_URL = os.environ.get("SENTINEL_STUN_URL", "stun:stun.l.google.com:19302")
DEFAULT_TURN_URL = (os.environ.get("SENTINEL_TURN_URL") or "").strip()
DEFAULT_TURN_USER = (os.environ.get("SENTINEL_TURN_USERNAME") or "").strip()
DEFAULT_TURN_CRED = (os.environ.get("SENTINEL_TURN_CREDENTIAL") or "").strip()

# Видео нягтрал ба хурдны хязгаар
DEFAULT_TARGET_FPS = int(os.environ.get("SENTINEL_STREAM_FPS", "5"))
DEFAULT_PREVIEW_WIDTH = int(os.environ.get("SENTINEL_PREVIEW_WIDTH", "640"))
DEFAULT_PREVIEW_HEIGHT = int(os.environ.get("SENTINEL_PREVIEW_HEIGHT", "360"))
MAX_CLIP_FRAMES = 25  # ~5 секунд буфер (RAM хэт ихэсгэхгүйн тулд)


def get_ice_servers_config() -> List[Dict[str, Any]]:
    """Хөтөч болон Python талд ашиглах STUN/TURN серверийн жагсаалт."""
    servers: List[Dict[str, Any]] = [{"urls": [DEFAULT_STUN_URL]}]
    if DEFAULT_TURN_URL:
        turn_entry: Dict[str, Any] = {"urls": [DEFAULT_TURN_URL]}
        if DEFAULT_TURN_USER and DEFAULT_TURN_CRED:
            turn_entry["username"] = DEFAULT_TURN_USER
            turn_entry["credential"] = DEFAULT_TURN_CRED
        servers.append(turn_entry)
    return servers


def _build_rtc_configuration() -> Any:
    if not AIORTC_AVAILABLE:
        return None
    ice_list = [
        RTCIceServer(
            urls=cfg["urls"],
            username=cfg.get("username"),
            credential=cfg.get("credential"),
        )
        for cfg in get_ice_servers_config()
    ]
    return RTCConfiguration(iceServers=ice_list)


def _encode_jpeg_and_gray(rgb_array: Any, width: int, height: int) -> Tuple[Optional[bytes], Any]:
    """RGB кадрыг preview JPEG зураг болон AI-д зориулсан жижиг саарал матриц болгоно."""
    if not IMAGING_AVAILABLE or rgb_array is None:
        return None, None
    img = Image.fromarray(rgb_array)
    if img.size != (width, height):
        img = img.resize((width, height))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=72)
    jpeg_bytes = buf.getvalue()

    gray_small = np.asarray(img.convert("L").resize((160, 90)), dtype=np.uint8)
    return jpeg_bytes, gray_small


class WebRTCReceiverManager:
    """Холбогдсон утасны камер бүрийн WebRTC (`RTCPeerConnection`) сессийг удирдана."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._peers: Dict[str, Any] = {}
        self._tasks: Dict[str, asyncio.Task[Any]] = {}
        self._latest_jpeg: Dict[str, bytes] = {}
        self._clip_ring: Dict[str, Deque[Tuple[float, bytes]]] = {}
        self._fps_limits: Dict[str, int] = {}
        self._res_limits: Dict[str, Tuple[int, int]] = {}
        self._states: Dict[str, str] = {}

    def set_stream_profile(self, camera_id: str, fps: int, width: int, height: int) -> None:
        """Тухайн камерын FPS болон зургийн хэмжээг тохируулна."""
        with self._lock:
            self._fps_limits[camera_id] = max(1, min(15, int(fps)))
            self._res_limits[camera_id] = (max(320, min(1280, int(width))), max(180, min(720, int(height))))

    def get_latest_jpeg(self, camera_id: str) -> Optional[bytes]:
        with self._lock:
            return self._latest_jpeg.get(camera_id)

    def get_clip_snapshot_count(self, camera_id: str) -> int:
        with self._lock:
            ring = self._clip_ring.get(camera_id)
            return len(ring) if ring else 0

    def get_webrtc_state(self, camera_id: str) -> str:
        with self._lock:
            return self._states.get(camera_id, "closed")

    async def handle_offer(
        self,
        camera_id: str,
        sdp: str,
        sdp_type: str,
        on_video_frame: Callable[[str, Any, bytes], Awaitable[None]],
        on_ice_state: Callable[[str, str], Awaitable[None]],
        on_local_ice_candidate: Optional[Callable[[Dict[str, Any]], Awaitable[None]]] = None,
    ) -> Dict[str, str]:
        """Утаснаас ирсэн WebRTC SDP offer-ийг хүлээн авч answer буцаана."""
        if not AIORTC_AVAILABLE:
            raise RuntimeError("WebRTC хүлээн авагчид `aiortc` болон `av` багцууд суугаагүй байна.")

        await self.close_peer(camera_id)

        pc = RTCPeerConnection(configuration=_build_rtc_configuration())
        with self._lock:
            self._peers[camera_id] = pc
            self._states[camera_id] = "connecting"
            if camera_id not in self._clip_ring:
                self._clip_ring[camera_id] = deque(maxlen=MAX_CLIP_FRAMES)

        @pc.on("connectionstatechange")
        async def _on_conn_change() -> None:
            state = str(pc.connectionState)
            with self._lock:
                self._states[camera_id] = state
            await on_ice_state(camera_id, state)
            if state in ("failed", "closed"):
                await self.close_peer(camera_id)

        @pc.on("icecandidate")
        async def _on_ice(candidate: Any) -> None:
            if candidate is not None and on_local_ice_candidate is not None:
                await on_local_ice_candidate(
                    {
                        "candidate": (
                            f"candidate:{candidate.foundation} {candidate.component} "
                            f"{candidate.protocol} {candidate.priority} {candidate.ip} "
                            f"{candidate.port} typ {candidate.type}"
                        ),
                        "sdpMid": candidate.sdpMid,
                        "sdpMLineIndex": candidate.sdpMLineIndex,
                    }
                )

        @pc.on("track")
        def _on_track(track: Any) -> None:
            # Нууцлалын дүрэм: Дуу биш зөвхөн видео урсгалыг зөвшөөрнө
            if getattr(track, "kind", "") != "video":
                try:
                    track.stop()
                except Exception:
                    pass
                return

            async def _read_video_frames() -> None:
                last_emit = 0.0
                try:
                    while True:
                        frame = await track.recv()
                        now = time.time()
                        with self._lock:
                            target_fps = self._fps_limits.get(camera_id, DEFAULT_TARGET_FPS)
                            target_w, target_h = self._res_limits.get(
                                camera_id, (DEFAULT_PREVIEW_WIDTH, DEFAULT_PREVIEW_HEIGHT)
                            )
                        if now - last_emit < (1.0 / max(1, target_fps)):
                            continue
                        last_emit = now

                        rgb = frame.to_ndarray(format="rgb24")
                        jpeg_bytes, gray_small = _encode_jpeg_and_gray(rgb, target_w, target_h)
                        if jpeg_bytes:
                            with self._lock:
                                self._latest_jpeg[camera_id] = jpeg_bytes
                                ring = self._clip_ring.setdefault(camera_id, deque(maxlen=MAX_CLIP_FRAMES))
                                ring.append((now, jpeg_bytes))
                            await on_video_frame(camera_id, gray_small, jpeg_bytes)
                except Exception:
                    pass

            task = asyncio.create_task(_read_video_frames())
            with self._lock:
                self._tasks[camera_id] = task

        await pc.setRemoteDescription(RTCSessionDescription(sdp=sdp, type=sdp_type))
        answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        return {"sdp": pc.localDescription.sdp, "type": pc.localDescription.type}

    async def add_remote_ice_candidate(self, camera_id: str, candidate_payload: Dict[str, Any]) -> None:
        if not AIORTC_AVAILABLE:
            return
        with self._lock:
            pc = self._peers.get(camera_id)
        if pc is None:
            return
        cand_str = (candidate_payload.get("candidate") or "").strip()
        if not cand_str:
            return
        if cand_str.startswith("candidate:"):
            cand_str = cand_str[len("candidate:") :]
        try:
            cand = candidate_from_sdp(cand_str)
            cand.sdpMid = candidate_payload.get("sdpMid")
            cand.sdpMLineIndex = candidate_payload.get("sdpMLineIndex")
            await pc.addIceCandidate(cand)
        except Exception:
            pass

    async def close_peer(self, camera_id: str) -> None:
        """WebRTC холболт болон санах ойн буферийг бүрэн хааж цэвэрлэнэ."""
        with self._lock:
            task = self._tasks.pop(camera_id, None)
            pc = self._peers.pop(camera_id, None)
            self._states[camera_id] = "closed"
            self._latest_jpeg.pop(camera_id, None)
            ring = self._clip_ring.get(camera_id)
            if ring:
                ring.clear()
        if task is not None and not task.done():
            task.cancel()
        if pc is not None:
            try:
                await pc.close()
            except Exception:
                pass
