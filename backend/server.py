"""
SENTINEL AI — FastAPI HTTPS Backend, WebRTC Receiver ба WebSocket Сервер.

Архитектур:
  Утасны камер -> WebRTC (aiortc) -> Python Backend -> PoseLift AI -> WebSocket -> Streamlit UI

Ажиллуулах команд (HTTPS):
    python3 backend/generate_dev_cert.py
    uvicorn backend.server:app --host 0.0.0.0 --port 8000 --ssl-keyfile backend/certs/key.pem --ssl-certfile backend/certs/cert.pem
"""

from __future__ import annotations

from datetime import datetime
import hashlib
import hmac
import html
import json
import os
from pathlib import Path
import secrets
import time
from typing import Any, Dict, List, Optional, Set
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from pydantic import BaseModel

import struct
import ast

from backend.ai_inference import AIInferenceManager
from backend.stg_nf_api import router as stg_nf_router
from backend.webrtc_receiver import (
    AIORTC_AVAILABLE,
    WebRTCReceiverManager,
    get_ice_servers_config,
)

# =============================================================================
# 1. Тохиргоо ба Төлөвийн Санах Ой
# =============================================================================
PAIRING_TTL_SECONDS = 180        # QR болон 6 оронтой кодын хүчинтэй хугацаа (3 минут)
HEARTBEAT_TIMEOUT_SECONDS = 12   # Утаснаас дохио ирэхгүй 12 сек болбол салсанд тооцно
MAX_CODE_ATTEMPTS = 5            # 6 оронтой код буруу оруулах дээд хязгаар

STATUS_DISCONNECTED = "Холбогдоогүй"
STATUS_CONNECTING = "Холбогдож байна"
STATUS_CONNECTED = "Холбогдсон"
STATUS_DROPPED = "Салсан"

POSELIFT_TEST_DIR = Path(__file__).resolve().parent.parent / "PoseLift" / "pose" / "test"
POSELIFT_GT_DIR = Path(__file__).resolve().parent.parent / "PoseLift" / "gt" / "test_frame_mask"


def compute_statistics(alerts: List[Dict[str, Any]]) -> Dict[str, int]:
    """Анхааруулгуудын нийт тоо болон төлөвийн статистик тооцоолно."""
    return {
        "total": len(alerts),
        "pending": sum(1 for a in alerts if a.get("review_status") == "Шалгах шаардлагатай"),
        "confirmed": sum(1 for a in alerts if a.get("review_status") == "Баталгаажсан"),
        "false_alert": sum(1 for a in alerts if a.get("review_status") == "Буруу анхааруулга"),
        "high_risk": sum(1 for a in alerts if a.get("risk_level") == "Өндөр"),
    }


def _read_npy_mask(path: Path) -> List[int]:
    if not path.exists():
        return []
    data = path.read_bytes()
    if len(data) < 12 or data[:6] != b"\x93NUMPY":
        return []
    major = data[6]
    hlen = struct.unpack("<H", data[8:10])[0] if major == 1 else struct.unpack("<I", data[8:12])[0]
    hdr_start = 10 if major == 1 else 12
    off = hdr_start + hlen
    hdr = ast.literal_eval(data[hdr_start:off].decode("latin1").strip())
    raw = data[off:]
    descr = hdr.get("descr", "|u1")
    if descr in ("|u1", "|b1", "<u1"):
        return [int(v) for v in raw]
    if descr == "<i8":
        return [int(v) for v in struct.unpack(f"<{len(raw) // 8}q", raw)]
    if descr == "<i4":
        return [int(v) for v in struct.unpack(f"<{len(raw) // 4}i", raw)]
    if descr == "<f8":
        return [int(round(v)) for v in struct.unpack(f"<{len(raw) // 8}d", raw)]
    if descr == "<f4":
        return [int(round(v)) for v in struct.unpack(f"<{len(raw) // 4}f", raw)]
    return []


def _load_poselift_initial_state() -> Dict[str, Any]:
    """PoseLift/pose/test ба gt/test_frame_mask бодит өгөгдлөөс анхны камер, клип ба анхааруулга үүсгэнэ."""
    cameras = [
        {"camera_id": "CAM-01", "name": "CAM-01 — Үүд", "location": "Үүд", "status": "Онлайн", "motion_status": "Хэвийн", "fps": 25, "resolution": "1920x1080", "last_frame_time": "2026-12-07 14:35:10", "poselift_clip_id": "01_0245", "timeline": []},
        {"camera_id": "CAM-02", "name": "CAM-02 — Гол тавиур", "location": "Гол тавиур", "status": "Онлайн", "motion_status": "Анхааруулгатай", "fps": 25, "resolution": "1920x1080", "last_frame_time": "2026-12-07 14:35:12", "poselift_clip_id": "01_0242", "timeline": []},
        {"camera_id": "CAM-03", "name": "CAM-03 — Касс", "location": "Касс", "status": "Онлайн", "motion_status": "Хэвийн", "fps": 30, "resolution": "2560x1440", "last_frame_time": "2026-12-07 14:35:14", "poselift_clip_id": "03_0247", "timeline": []},
        {"camera_id": "CAM-04", "name": "CAM-04 — Агуулах", "location": "Агуулах", "status": "Офлайн", "motion_status": "Холболт тасарсан", "fps": 0, "resolution": "1920x1080", "last_frame_time": "2026-12-07 12:10:44", "poselift_clip_id": "04_0237", "timeline": []},
    ]
    alerts: List[Dict[str, Any]] = []
    video_clips: Dict[str, Dict[str, Any]] = {}

    seeds = [
        ("INC-2026-114", "CAM-02", "Гол тавиур", "01_0242", 0.89, "Өндөр", "Шалгах шаардлагатай"),
        ("INC-2026-113", "CAM-02", "Гол тавиур", "04_0213", 0.72, "Дунд", "Шалгах шаардлагатай"),
        ("INC-2026-111", "CAM-01", "Үүдний хэсэг", "01_0245", 0.86, "Өндөр", "Баталгаажсан"),
        ("INC-2026-110", "CAM-03", "Кассны хэсэг", "03_0260", 0.78, "Дунд", "Баталгаажсан"),
    ]
    for alert_id, cam_id, loc, pl_id, score, risk, status in seeds:
        clip_id = f"CLIP-{cam_id.replace('-', '')}-{alert_id.split('-')[-1]}"
        mask = _read_npy_mask(POSELIFT_GT_DIR / f"{pl_id}.npy")
        anom_frames = sum(1 for v in mask if v > 0)
        total_frames = len(mask) or 60
        video_clips[clip_id] = {
            "clip_id": clip_id,
            "poselift_clip_id": pl_id,
            "camera_id": cam_id,
            "camera_name": f"{cam_id} — {loc}",
            "source_type": "poselift_test",
            "video_url": "",
            "pre_seconds": 5,
            "post_seconds": 5,
            "event_offset_sec": 5.0,
            "duration_seconds": 13.0,
            "clip_window": f"PoseLift Test {pl_id} ({anom_frames}/{total_frames} сэжигтэй кадр)",
            "event_timestamp": "2026-12-07 14:22:18",
        }
        alerts.append({
            "alert_id": alert_id,
            "camera_id": cam_id,
            "camera_name": f"{cam_id} — {loc}",
            "camera_location": loc,
            "timestamp": "2026-12-07 14:22:18",
            "ml_score": score,
            "risk_level": risk,
            "movement_summary": f"PoseLift Test ({pl_id}) дарааллаас хэвийн бус хөдөлгөөн илэрлээ.",
            "genai_explanation": f"PoseLift Test ({pl_id}) бичлэгийн {total_frames} кадраас {anom_frames} кадрт сэжигтэй хөдөлгөөн тэмдэглэгдсэн.",
            "review_status": status,
            "employee_notes": "",
            "is_new": status == "Шалгах шаардлагатай",
            "video_clip_id": clip_id,
            "movement_features": {
                "body_orientation_changes": f"PoseLift Test · {pl_id}",
                "hand_position_changes": f"AI оноо {int(round(score * 100))}%",
                "movement_duration": f"{total_frames} кадр",
            },
            "reviewed_at": None,
            "review_history": [],
        })
    return {"cameras": cameras, "alerts": alerts, "video_clips": video_clips}


app = FastAPI(title="SENTINEL AI WebRTC & AI Inference Server", version="2.0.0")
app.include_router(stg_nf_router)

_allowed_origins_env = os.environ.get(
    "SENTINEL_ALLOWED_ORIGINS",
    "http://localhost:3000,https://localhost:3000,http://127.0.0.1:3000,https://127.0.0.1:3000",
)
ALLOWED_ORIGINS = [o.strip() for o in _allowed_origins_env.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type"],
)

# Үндсэн камер, анхааруулга ба PoseLift test клипийн төлөв
_initial_state = _load_poselift_initial_state()
_alerts: List[Dict[str, Any]] = []
_cameras: List[Dict[str, Any]] = [{**c, "motion_status": "Демо камер", "timeline": []} for c in _initial_state["cameras"]]
_video_clips: Dict[str, Dict[str, Any]] = {}

# Утасны холболт болон WebRTC/AI удирдлагын санах ой
# Аюулгүй байдал: Нууц token-ийг хэзээ ч ил хадгалахгүй, зөвхөн SHA-256 hash хадгална.
_pairing_sessions: Dict[str, Dict[str, Any]] = {}
_mobile_cameras: Dict[str, Dict[str, Any]] = {}
_mobile_websockets: Dict[str, WebSocket] = {}
_alert_subscribers: Set[WebSocket] = set()
_next_mobile_cam_num = 5
_next_alert_seq = 120

webrtc_manager = WebRTCReceiverManager()
ai_manager = AIInferenceManager()

MOBILE_HTML_PATH = Path(__file__).parent / "mobile_camera.html"


# =============================================================================
# 2. Хүсэлтийн Модел ба Туслах Функцүүд
# =============================================================================
class ReviewRequest(BaseModel):
    review_status: str
    employee_notes: str = ""
    reviewed_by: str = "Ээлжийн менежер"
    reviewed_at: Optional[str] = None


class PairingCreateRequest(BaseModel):
    camera_label: str = "Утасны камер"
    public_base_url: Optional[str] = None


class AuthorizeCodeRequest(BaseModel):
    pairing_code: str
    device_name: Optional[str] = None


class StreamProfileRequest(BaseModel):
    fps: int = 5
    width: int = 640
    height: int = 360


def _sha256_hex(raw: bytes | str) -> str:
    data = raw.encode("utf-8") if isinstance(raw, str) else raw
    return hashlib.sha256(data).hexdigest()


def _find_session_by_token(token: str, include_status_lookup: bool = False) -> Optional[Dict[str, Any]]:
    """Өгөгдсөн token-ийг SHA-256 hash-аар нь тулгаж сесс олно (тогтмол хугацааны харьцуулалт)."""
    if not token:
        return None
    candidate = _sha256_hex(token)
    for sess in _pairing_sessions.values():
        tok_h = sess.get("token_hash", "")
        if tok_h and hmac.compare_digest(tok_h, candidate):
            return sess
        if include_status_lookup:
            stat_h = sess.get("status_lookup_hash", "")
            if stat_h and hmac.compare_digest(stat_h, candidate):
                return sess
    return None


def _is_camera_online(cam: Dict[str, Any]) -> bool:
    return cam.get("status") == "Онлайн" and cam.get("connection_status", STATUS_CONNECTED) != STATUS_DROPPED


def _find_camera(camera_id: str) -> Dict[str, Any]:
    """Үндсэн эсвэл утасны камеруудаас ID-аар хайж олно; олдохгүй бол 404 буцаана."""
    cam = _mobile_cameras.get(camera_id) or next(
        (c for c in _cameras if c["camera_id"] == camera_id), None
    )
    if not cam:
        raise HTTPException(status_code=404, detail="Камер олдсонгүй.")
    return cam


def _allocate_mobile_camera_id() -> str:
    global _next_mobile_cam_num
    cam_id = f"CAM-{_next_mobile_cam_num:02d}"
    _next_mobile_cam_num += 1
    return cam_id


def _allocate_alert_id() -> str:
    global _next_alert_seq
    _next_alert_seq += 1
    return f"INC-{datetime.now().year}-{_next_alert_seq:03d}"


async def _broadcast_alert_event(event: Dict[str, Any]) -> None:
    """Холбогдсон бүх frontend клиент рүү WS /ws/alerts сувгаар мэдээлэл илгээнэ."""
    if not _alert_subscribers:
        return
    dead: List[WebSocket] = []
    payload = json.dumps(event, ensure_ascii=False)
    for ws in list(_alert_subscribers):
        try:
            await ws.send_text(payload)
        except Exception:
            dead.append(ws)
    for ws in dead:
        _alert_subscribers.discard(ws)


def _sweep_expired_and_stale() -> None:
    """Хугацаа нь дууссан QR/код болон дохио нь тасарсан утасны камерыг автоматаар цэвэрлэнэ."""
    now = time.time()
    for sess in _pairing_sessions.values():
        if (
            not sess["token_consumed"]
            and sess["status"] == STATUS_DISCONNECTED
            and now > sess["expires_at"]
        ):
            sess["expired"] = True
            sess["token_hash"] = ""

    for cam_id, cam in _mobile_cameras.items():
        if cam["connection_status"] == STATUS_CONNECTED:
            last_beat = max(cam.get("last_frame_epoch", 0.0), cam.get("last_heartbeat_epoch", 0.0))
            if now - last_beat > HEARTBEAT_TIMEOUT_SECONDS:
                cam["connection_status"] = STATUS_DROPPED
                cam["status"] = "Офлайн"
                cam["motion_status"] = "Салсан"
                cam["webrtc_state"] = "disconnected"
                ai_manager.mark_camera_disconnected(cam_id)
                sid = cam.get("session_id")
                if sid and sid in _pairing_sessions:
                    _pairing_sessions[sid]["status"] = STATUS_DROPPED


def _enrich_camera_view(cam: Dict[str, Any]) -> Dict[str, Any]:
    """Камерын мэдээлэл дээр сервер дээрх AI шинжилгээний төлөв ба Anomaly Score-ийг нэгтгэнэ."""
    cam_id = cam["camera_id"]
    ai_state = ai_manager.get_status(cam_id, camera_connected=_is_camera_online(cam))
    out = {k: v for k, v in cam.items() if k not in ("session_id", "device_id")}
    out.update(
        {
            "analysis_running": ai_state["analysis_running"],
            "analysis_status": ai_state["analysis_status"],
            "anomaly_score": ai_state["anomaly_score"],
            "risk_level": ai_state["risk_level"],
            "explanation": ai_state["explanation"],
            "anomaly_updated_at": ai_state["updated_at"],
            "model_source": ai_state["model_source"],
            "is_demo_score": ai_state["is_demo"],
        }
    )
    return out


def _register_alert_from_score(cam_id: str, score_update: Dict[str, Any]) -> Dict[str, Any]:
    """AI оноо босго давсан үед шинэ анхааруулга болон клипийн бичлэг үүсгэнэ."""
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    alert_id = _allocate_alert_id()
    clip_id = f"CLIP-{cam_id}-{alert_id.split('-')[-1]}"
    cam_obj = _mobile_cameras[cam_id]

    _video_clips[clip_id] = {
        "clip_id": clip_id,
        "camera_id": cam_id,
        "camera_name": cam_obj["name"],
        "source_type": "demo_clip" if score_update["is_demo"] else "cctv_clip",
        "video_url": "",
        "pre_seconds": 5,
        "post_seconds": 5,
        "event_offset_sec": 5.0,
        "duration_seconds": 10.0,
        "clip_window": f"{now_str} (-5с / +5с WebRTC буфер)",
        "event_timestamp": now_str,
    }
    new_alert = {
        "alert_id": alert_id,
        "camera_id": cam_id,
        "camera_name": cam_obj["name"],
        "camera_location": cam_obj["location"],
        "timestamp": now_str,
        "ml_score": score_update["anomaly_score"],
        "risk_level": score_update["risk_level"],
        "movement_summary": score_update["explanation"],
        "genai_explanation": score_update["explanation"],
        "review_status": "Шалгах шаардлагатай",
        "employee_notes": "",
        "is_new": True,
        "video_clip_id": clip_id,
        "movement_features": {
            "body_orientation_changes": score_update["model_source"],
            "hand_position_changes": f"AI оноо {int(round(score_update['anomaly_score'] * 100))}%",
            "movement_duration": "Шууд урсгал",
        },
        "reviewed_at": None,
        "review_history": [],
    }
    _alerts.insert(0, new_alert)
    cam_obj["motion_status"] = "Анхааруулгатай"
    cam_obj["timeline"].insert(
        0,
        {
            "time": datetime.now().strftime("%H:%M:%S"),
            "event": f"{score_update['explanation']} ({alert_id})",
            "score": score_update["anomaly_score"],
            "risk": score_update["risk_level"],
        },
    )
    return new_alert


# =============================================================================
# 3. Үндсэн SENTINEL AI REST API
# =============================================================================
@app.get("/api/alerts")
def api_get_alerts() -> Dict[str, Any]:
    return {"alerts": _alerts}


@app.get("/api/alerts/{alert_id}")
def api_get_alert_details(alert_id: str) -> Dict[str, Any]:
    match = next((a for a in _alerts if a["alert_id"] == alert_id), None)
    if not match:
        raise HTTPException(status_code=404, detail="Анхааруулга олдсонгүй.")
    return match


@app.get("/api/clips/{clip_id}")
def api_get_clip(clip_id: str) -> Dict[str, Any]:
    clip = _video_clips.get(clip_id)
    if not clip:
        raise HTTPException(status_code=404, detail="Бичлэг олдсонгүй.")
    return clip


@app.get("/api/statistics")
def api_get_statistics() -> Dict[str, int]:
    return compute_statistics(_alerts)


@app.get("/api/cameras")
def api_get_cameras() -> Dict[str, Any]:
    _sweep_expired_and_stale()
    combined = [_enrich_camera_view(c) for c in _cameras] + [
        _enrich_camera_view(mc) for mc in _mobile_cameras.values()
    ]
    return {"cameras": combined, "aiortc_available": AIORTC_AVAILABLE}


@app.post("/api/alerts/{alert_id}/review")
def api_post_review(alert_id: str, body: ReviewRequest) -> Dict[str, Any]:
    match = next((a for a in _alerts if a["alert_id"] == alert_id), None)
    if not match:
        raise HTTPException(status_code=404, detail="Анхааруулга олдсонгүй.")
    reviewed_at = body.reviewed_at or datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    match["review_status"] = body.review_status
    match["employee_notes"] = body.employee_notes
    match["is_new"] = False
    match["reviewed_at"] = reviewed_at
    match.setdefault("review_history", []).insert(
        0,
        {
            "reviewed_at": reviewed_at,
            "reviewed_by": body.reviewed_by,
            "status": body.review_status,
            "notes": body.employee_notes,
        },
    )
    return {"ok": True, "alert": match}


# =============================================================================
# 4. Камер бүрийн AI шинжилгээ удирдах API (Start / Stop / Anomaly Score)
# =============================================================================
@app.get("/api/cameras/{camera_id}/analysis/status")
def api_get_analysis_status(camera_id: str) -> Dict[str, Any]:
    _sweep_expired_and_stale()
    cam = _find_camera(camera_id)
    return ai_manager.get_status(camera_id, camera_connected=_is_camera_online(cam))


@app.post("/api/cameras/{camera_id}/analysis/start")
async def api_start_analysis(camera_id: str) -> Dict[str, Any]:
    _sweep_expired_and_stale()
    cam = _find_camera(camera_id)
    ok, msg, state = ai_manager.start_analysis(camera_id, camera_connected=_is_camera_online(cam))
    if not ok:
        raise HTTPException(status_code=400, detail=msg)
    ws = _mobile_websockets.get(camera_id)
    if ws is not None:
        try:
            await ws.send_text(json.dumps({"type": "command", "command": "start_analysis"}))
        except Exception:
            pass
    return {"ok": True, "message": msg, **state}


@app.post("/api/cameras/{camera_id}/analysis/stop")
async def api_stop_analysis(camera_id: str) -> Dict[str, Any]:
    _sweep_expired_and_stale()
    cam = _find_camera(camera_id)
    _, msg, state = ai_manager.stop_analysis(camera_id, camera_connected=_is_camera_online(cam))
    ws = _mobile_websockets.get(camera_id)
    if ws is not None:
        try:
            await ws.send_text(json.dumps({"type": "command", "command": "stop_analysis"}))
        except Exception:
            pass
    return {"ok": True, "message": msg, **state}


@app.get("/api/cameras/{camera_id}/anomaly-score")
def api_get_anomaly_score(camera_id: str) -> Dict[str, Any]:
    _sweep_expired_and_stale()
    cam = _find_camera(camera_id)
    return ai_manager.get_status(camera_id, camera_connected=_is_camera_online(cam))


# =============================================================================
# 5. Утас холбох (Pairing), Салгах ба WebRTC Preview API
# =============================================================================
@app.get("/api/mobile/ice-config")
def api_ice_config() -> Dict[str, Any]:
    return {"iceServers": get_ice_servers_config(), "aiortc_available": AIORTC_AVAILABLE}


@app.post("/api/mobile/pair")
@app.post("/api/mobile/pairing")
def api_create_pairing(req: PairingCreateRequest, request: Request) -> Dict[str, Any]:
    """Нэг удаагийн, 180 сек хүчинтэй pairing token болон 6 оронтой код үүсгэнэ."""
    _sweep_expired_and_stale()
    label = (req.camera_label or "Утасны камер").strip()[:48] or "Утасны камер"
    camera_id = _allocate_mobile_camera_id()

    session_id = secrets.token_urlsafe(12)
    pairing_token = secrets.token_urlsafe(24)
    pairing_code = f"{secrets.randbelow(900000) + 100000}"
    expires_at = time.time() + PAIRING_TTL_SECONDS

    tok_hash = _sha256_hex(pairing_token)
    _pairing_sessions[session_id] = {
        "session_id": session_id,
        "camera_id": camera_id,
        "camera_label": label,
        "camera_name": f"{camera_id} — {label}",
        "device_name": label,
        "device_id": None,
        "token_hash": tok_hash,
        "status_lookup_hash": tok_hash,
        "code_hash": _sha256_hex(pairing_code),
        "failed_attempts": 0,
        "token_consumed": False,
        "canceled": False,
        "expired": False,
        "connected_verified": False,
        "webrtc_state": "new",
        "status": STATUS_DISCONNECTED,
        "created_at": time.time(),
        "expires_at": expires_at,
    }

    if req.public_base_url:
        parsed = urlparse(req.public_base_url.strip())
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise HTTPException(status_code=400, detail="Буруу public_base_url хаяг.")
        base_url = f"{parsed.scheme}://{parsed.netloc}"
    else:
        base_url = str(request.base_url).rstrip("/")

    return {
        "pairing_token": pairing_token,
        "pairing_ref": pairing_token,
        "pairing_code": pairing_code,
        "camera_id": camera_id,
        "camera_name": f"{camera_id} — {label}",
        "status": STATUS_DISCONNECTED,
        "expires_in_sec": PAIRING_TTL_SECONDS,
        "connect_url": f"{base_url}/mobile/pair/{pairing_token}",
        "mobile_entry_url": f"{base_url}/mobile",
        "aiortc_available": AIORTC_AVAILABLE,
    }


@app.get("/api/mobile/pair/{token}/status")
@app.get("/api/mobile/pairing/{token}")
def api_get_pairing_status(token: str) -> Dict[str, Any]:
    _sweep_expired_and_stale()
    sess = _find_session_by_token(token, include_status_lookup=True)
    if not sess or sess["canceled"]:
        raise HTTPException(status_code=404, detail="Холболтын сесс олдсонгүй.")
    remaining = max(0, int(sess["expires_at"] - time.time())) if not sess["token_consumed"] else 0
    return {
        "camera_id": sess["camera_id"],
        "camera_name": sess["camera_name"],
        "device_name": sess.get("device_name", sess["camera_label"]),
        "status": sess["status"],
        "webrtc_state": sess.get("webrtc_state", "new"),
        "connected_verified": bool(sess.get("connected_verified", False)),
        "token_consumed": bool(sess["token_consumed"]),
        "expired": bool(sess["expired"]),
        "remaining_sec": remaining,
    }


@app.delete("/api/mobile/pairing/{token}")
async def api_cancel_pairing(token: str) -> Dict[str, Any]:
    sess = _find_session_by_token(token, include_status_lookup=True)
    if sess:
        sess["canceled"] = True
        sess["token_hash"] = ""
        sess["status"] = STATUS_DROPPED
        await _disconnect_camera_internal(sess["camera_id"])
    return {"ok": True, "status": STATUS_DROPPED}


async def _disconnect_camera_internal(camera_id: str) -> None:
    """WebRTC peer, AI шинжилгээ болон утасны WebSocket холболтыг цэвэрхэн хаана."""
    await webrtc_manager.close_peer(camera_id)
    ai_manager.mark_camera_disconnected(camera_id)
    if camera_id in _mobile_cameras:
        cam = _mobile_cameras[camera_id]
        cam["connection_status"] = STATUS_DROPPED
        cam["status"] = "Офлайн"
        cam["motion_status"] = "Салсан"
        cam["webrtc_state"] = "closed"
        sid = cam.get("session_id")
        if sid and sid in _pairing_sessions:
            _pairing_sessions[sid]["canceled"] = True
            _pairing_sessions[sid]["token_hash"] = ""
            _pairing_sessions[sid]["status"] = STATUS_DROPPED
            _pairing_sessions[sid]["connected_verified"] = False

    ws = _mobile_websockets.pop(camera_id, None)
    if ws is not None:
        try:
            await ws.send_text(json.dumps({"type": "command", "command": "disconnect"}))
            await ws.close(code=1000)
        except Exception:
            pass


@app.post("/api/mobile/disconnect/{camera_id}")
@app.post("/api/mobile/cameras/{camera_id}/disconnect")
async def api_disconnect_mobile_camera(camera_id: str) -> Dict[str, Any]:
    if camera_id not in _mobile_cameras:
        raise HTTPException(status_code=404, detail="Утасны камер олдсонгүй.")
    await _disconnect_camera_internal(camera_id)
    await _broadcast_alert_event(
        {"type": "camera_status", "camera_id": camera_id, "status": "Офлайн", "connection_status": STATUS_DROPPED}
    )
    return {"ok": True, "camera_id": camera_id, "status": STATUS_DROPPED}


@app.get("/api/mobile/cameras")
def api_list_mobile_cameras() -> Dict[str, Any]:
    _sweep_expired_and_stale()
    return {"cameras": [_enrich_camera_view(mc) for mc in _mobile_cameras.values()]}


@app.post("/api/mobile/cameras/{camera_id}/profile")
def api_set_camera_profile(camera_id: str, req: StreamProfileRequest) -> Dict[str, Any]:
    if camera_id not in _mobile_cameras:
        raise HTTPException(status_code=404, detail="Утасны камер олдсонгүй.")
    webrtc_manager.set_stream_profile(camera_id, req.fps, req.width, req.height)
    _mobile_cameras[camera_id]["fps"] = req.fps
    _mobile_cameras[camera_id]["resolution"] = f"{req.width}x{req.height}"
    return {"ok": True, "camera_id": camera_id, "fps": req.fps, "resolution": f"{req.width}x{req.height}"}


@app.get("/api/mobile/frame/{camera_id}")
def api_get_mobile_frame(camera_id: str) -> Response:
    _sweep_expired_and_stale()
    cam = _mobile_cameras.get(camera_id)
    if not cam or cam["connection_status"] != STATUS_CONNECTED:
        raise HTTPException(status_code=404, detail="Утасны камер идэвхгүй байна.")
    frame = webrtc_manager.get_latest_jpeg(camera_id)
    if not frame:
        raise HTTPException(status_code=404, detail="WebRTC дүрс хараахан ирээгүй байна.")
    return Response(content=frame, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


# =============================================================================
# 6. Утасны Хөтөч Дээрх Хуудас (/mobile/pair/{token} ба /mobile)
# =============================================================================
@app.get("/mobile/pair/{token}", response_class=HTMLResponse)
@app.get("/mobile/connect/{token}", response_class=HTMLResponse)
def mobile_pair_page(token: str) -> HTMLResponse:
    _sweep_expired_and_stale()
    sess = _find_session_by_token(token, include_status_lookup=False)
    if not sess or sess["canceled"] or sess["expired"] or sess["token_consumed"] or time.time() > sess["expires_at"]:
        return HTMLResponse(
            content=(
                "<!DOCTYPE html><html lang='mn'><head><meta charset='UTF-8'/>"
                "<meta name='viewport' content='width=device-width, initial-scale=1.0'/>"
                "<title>SENTINEL AI — Холболт хүчингүй</title></head>"
                "<body style='font-family:sans-serif;background:#F5F7FA;padding:24px;'>"
                "<div style='max-width:420px;margin:0 auto;background:#fff;border:1px solid #E1E6EC;"
                "border-radius:8px;padding:18px;color:#202B38;'>"
                "<h3 style='margin-top:0;color:#C94C4C;'>Холболт хүчингүй болсон</h3>"
                "<p style='font-size:14px;'>Энэ QR холболтын хугацаа дууссан, цуцлагдсан эсвэл өөр төхөөрөмж дээр ашиглагдсан байна. "
                "Хяналтын дэлгэц дээрээс шинэ QR код үүсгэнэ үү.</p></div></body></html>"
            ),
            status_code=410,
            headers={"Cache-Control": "no-store"},
        )

    raw_html = MOBILE_HTML_PATH.read_text(encoding="utf-8")
    rendered = (
        raw_html.replace("__CAMERA_LABEL__", html.escape(sess["camera_label"], quote=True))
        .replace("__CAMERA_ID__", html.escape(sess["camera_id"], quote=True))
        .replace("__PAIR_TOKEN__", html.escape(token, quote=True))
    )
    return HTMLResponse(content=rendered, headers={"Cache-Control": "no-store"})


@app.get("/mobile", response_class=HTMLResponse)
def mobile_code_entry_page() -> HTMLResponse:
    raw_html = MOBILE_HTML_PATH.read_text(encoding="utf-8")
    rendered = (
        raw_html.replace("__CAMERA_LABEL__", "Утасны камер (Кодоор холбох)")
        .replace("__CAMERA_ID__", "Холболтын кодоор тодорхойлогдоно")
        .replace("__PAIR_TOKEN__", "")
    )
    return HTMLResponse(content=rendered, headers={"Cache-Control": "no-store"})


@app.post("/api/mobile/authorize-code")
def api_authorize_by_code(body: AuthorizeCodeRequest, request: Request) -> Dict[str, Any]:
    """6 оронтой кодыг шалгаж зөв бол зөвхөн нэг төхөөрөмжид WS signaling token олгоно."""
    _sweep_expired_and_stale()
    digits = "".join(ch for ch in (body.pairing_code or "") if ch.isdigit())
    if len(digits) != 6:
        raise HTTPException(status_code=400, detail="6 оронтой холболтын код оруулна уу.")

    origin = request.headers.get("origin")
    host = request.headers.get("host")
    if origin and host and urlparse(origin).netloc != host:
        raise HTTPException(status_code=403, detail="Зөвшөөрөлгүй эх үүсвэр.")

    candidate_hash = _sha256_hex(digits)
    matched: Optional[Dict[str, Any]] = None
    now = time.time()

    for sess in _pairing_sessions.values():
        if sess["canceled"] or sess["token_consumed"] or sess["expired"] or now > sess["expires_at"]:
            continue
        if sess.get("failed_attempts", 0) >= MAX_CODE_ATTEMPTS:
            continue
        if hmac.compare_digest(sess.get("code_hash", ""), candidate_hash):
            matched = sess
            break

    if matched is None:
        for sess in _pairing_sessions.values():
            if not sess["canceled"] and not sess["token_consumed"] and not sess["expired"]:
                sess["failed_attempts"] = sess.get("failed_attempts", 0) + 1
                if sess["failed_attempts"] >= MAX_CODE_ATTEMPTS:
                    sess["expired"] = True
                    sess["token_hash"] = ""
        raise HTTPException(status_code=401, detail="Холболтын код буруу эсвэл хугацаа нь дууссан байна.")

    if body.device_name:
        matched["device_name"] = body.device_name.strip()[:48] or matched["camera_label"]

    ws_token = secrets.token_urlsafe(24)
    matched["token_hash"] = _sha256_hex(ws_token)
    matched["code_hash"] = ""
    return {
        "ok": True,
        "ws_token": ws_token,
        "camera_id": matched["camera_id"],
        "camera_name": matched["camera_name"],
    }


# =============================================================================
# 7. WebSocket Сувгууд (/ws/alerts ба /ws/mobile/{token})
# =============================================================================
@app.websocket("/ws/alerts")
async def ws_alerts_stream(websocket: WebSocket) -> None:
    """Шинэ анхааруулга болон Anomaly Score өөрчлөлтийг Streamlit рүү дамжуулна."""
    await websocket.accept()
    _alert_subscribers.add(websocket)
    try:
        await websocket.send_text(
            json.dumps({"type": "snapshot", "alerts_count": len(_alerts)}, ensure_ascii=False)
        )
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        _alert_subscribers.discard(websocket)


@app.websocket("/ws/mobile/{token}")
async def ws_mobile_signaling(websocket: WebSocket, token: str) -> None:
    """
    Утасны WebRTC signaling суваг (offer/answer/ICE/heartbeat/команд).
    Анхаар: Видео кадрууд WebSocket-оор бус, WebRTC-ээр дамжина.
    """
    _sweep_expired_and_stale()

    origin = websocket.headers.get("origin")
    host = websocket.headers.get("host")
    if origin and host and urlparse(origin).netloc != host:
        await websocket.close(code=4403)
        return

    sess = _find_session_by_token(token, include_status_lookup=False)
    if (
        not sess
        or sess["canceled"]
        or sess["expired"]
        or sess["token_consumed"]
        or time.time() > sess["expires_at"]
    ):
        await websocket.close(code=4401)
        return

    await websocket.accept()
    cam_id = sess["camera_id"]
    device_id = websocket.query_params.get("device_id") or secrets.token_hex(8)

    # Нэг удаагийн token-ийг баталгаажсан даруйд хүчингүй болгоно (давхар ашиглалтаас хамгаална)
    sess["token_consumed"] = True
    sess["token_hash"] = ""
    sess["code_hash"] = ""
    sess["device_id"] = device_id
    sess["status"] = STATUS_CONNECTING
    _mobile_websockets[cam_id] = websocket

    async def _on_video_frame(cid: str, gray_small: Any, _jpeg_bytes: bytes) -> None:
        """WebRTC-ээр бодит кадр ирэх бүрт дуудагдана."""
        now_epoch = time.time()
        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        sess["status"] = STATUS_CONNECTED
        sess["connected_verified"] = True
        sess["webrtc_state"] = "connected"

        if cid not in _mobile_cameras:
            _mobile_cameras[cid] = {
                "camera_id": cid,
                "name": sess["camera_name"],
                "location": sess.get("device_name") or sess["camera_label"],
                "device_name": sess.get("device_name") or sess["camera_label"],
                "status": "Онлайн",
                "connection_status": STATUS_CONNECTED,
                "webrtc_state": "connected",
                "motion_status": "Хэвийн",
                "fps": 5,
                "resolution": "640x360",
                "last_frame_time": now_str,
                "last_connected_at": now_str,
                "last_frame_epoch": now_epoch,
                "last_heartbeat_epoch": now_epoch,
                "is_mobile": True,
                "session_id": sess["session_id"],
                "device_id": device_id,
                "timeline": [],
            }
            ai_manager.mark_camera_connected(cid)
        else:
            cam = _mobile_cameras[cid]
            cam["status"] = "Онлайн"
            cam["connection_status"] = STATUS_CONNECTED
            cam["webrtc_state"] = "connected"
            cam["last_frame_time"] = now_str
            cam["last_frame_epoch"] = now_epoch
            cam["last_heartbeat_epoch"] = now_epoch

        # Зөвхөн «Шинжилгээ эхлүүлэх» дарсан үед AI шинжилгээ хийж анхааруулга илгээнэ
        score_update, should_alert = ai_manager.process_frame(cid, gray_small)
        if score_update is not None:
            await _broadcast_alert_event({"type": "anomaly_update", **score_update})
        if should_alert and score_update is not None:
            new_alert = _register_alert_from_score(cid, score_update)
            await _broadcast_alert_event({"type": "new_alert", "alert": new_alert})

    async def _on_ice_state(cid: str, state: str) -> None:
        sess["webrtc_state"] = state
        if cid in _mobile_cameras:
            _mobile_cameras[cid]["webrtc_state"] = state
            if state in ("disconnected", "failed", "closed"):
                _mobile_cameras[cid]["connection_status"] = STATUS_DROPPED
                _mobile_cameras[cid]["status"] = "Офлайн"
                _mobile_cameras[cid]["motion_status"] = "Салсан"
                ai_manager.mark_camera_disconnected(cid)
        try:
            await websocket.send_text(json.dumps({"type": "webrtc_state", "state": state}))
        except Exception:
            pass

    async def _on_local_ice(cand: Dict[str, Any]) -> None:
        try:
            await websocket.send_text(json.dumps({"type": "ice_candidate", "candidate": cand}))
        except Exception:
            pass

    try:
        await websocket.send_text(
            json.dumps(
                {
                    "type": "authorized",
                    "camera_id": cam_id,
                    "camera_name": sess["camera_name"],
                    "iceServers": get_ice_servers_config(),
                }
            )
        )

        while True:
            msg = json.loads(await websocket.receive_text())
            mtype = msg.get("type")

            if mtype == "device_info":
                dname = str(msg.get("device_name") or "").strip()[:48]
                if dname:
                    sess["device_name"] = dname
                    sess["camera_name"] = f"{cam_id} — {dname}"
                    if cam_id in _mobile_cameras:
                        _mobile_cameras[cam_id]["device_name"] = dname
                        _mobile_cameras[cam_id]["name"] = sess["camera_name"]
                        _mobile_cameras[cam_id]["location"] = dname

            elif mtype == "webrtc_offer":
                try:
                    answer = await webrtc_manager.handle_offer(
                        camera_id=cam_id,
                        sdp=msg.get("sdp", ""),
                        sdp_type=msg.get("sdp_type", "offer"),
                        on_video_frame=_on_video_frame,
                        on_ice_state=_on_ice_state,
                        on_local_ice_candidate=_on_local_ice,
                    )
                    await websocket.send_text(json.dumps({"type": "webrtc_answer", **answer}))
                except RuntimeError as exc:
                    await websocket.send_text(json.dumps({"type": "error", "detail": str(exc)}))

            elif mtype == "ice_candidate":
                await webrtc_manager.add_remote_ice_candidate(cam_id, msg.get("candidate") or {})

            elif mtype == "heartbeat":
                if cam_id in _mobile_cameras:
                    _mobile_cameras[cam_id]["last_heartbeat_epoch"] = time.time()
                await websocket.send_text(json.dumps({"type": "heartbeat_ack"}))

            elif mtype == "disconnect":
                break
    except WebSocketDisconnect:
        pass
    finally:
        await _disconnect_camera_internal(cam_id)
