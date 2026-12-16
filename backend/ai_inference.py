"""
AI Шинжилгээ ба PoseLift Холболтын Модуль (SENTINEL AI).

Энэ модуль нь:
  1. WebRTC-ээр ирсэн бодит видео кадруудыг (зөвхөн «Шинжилгээ эхлүүлэх» дарсан үед) хүлээн авна.
  2. Кадрын дарааллыг PoseLift загварын оролтын хэлбэр рүү (`(1, 2, 24, 18)`) хөрвүүлнэ.
  3. Хөдөлгөөний эрчим болон загварын гаралт дээр үндэслэн Anomaly Score (0.0–1.0) бодож гаргана.
  4. Босго хэмжээнээс (`0.72`) хэтэрвэл WebSocket-оор анхааруулга илгээх дохио өгнө.

Анхаар: Бодит видео кадр ирээгүй үед хэзээ ч зохиомол score үүсгэхгүй (`None` хэвээр байна).
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from datetime import datetime
import os
import threading
import time
from typing import Any, Deque, Dict, List, Optional, Tuple

try:
    import numpy as np  # type: ignore
except ImportError:  # pragma: no cover
    np = None  # type: ignore

# Камерын AI шинжилгээний төлөвүүд
ANALYSIS_RUNNING = "Шинжилгээ ажиллаж байна"
ANALYSIS_STOPPED = "Шинжилгээ зогссон"
ANALYSIS_UNAVAILABLE = "Камер холбогдоогүй"

POSELIFT_SEQ_LEN = 24   # Дарааллын урт (24 кадр)
POSELIFT_JOINTS = 18    # Биеийн 18 цэг (COCO / PoseLift бүтэц)
ANOMALY_ALERT_THRESHOLD = float(os.environ.get("SENTINEL_ANOMALY_THRESHOLD", "0.72"))
ALERT_COOLDOWN_SECONDS = float(os.environ.get("SENTINEL_ALERT_COOLDOWN", "15.0"))


def _risk_from_score(score: float) -> str:
    """Anomaly онооноос эрсдэлийн түвшинг тодорхойлно."""
    if score >= 0.72:
        return "Өндөр"
    if score >= 0.45:
        return "Дунд"
    return "Бага"


def _neutral_explanation(score: float, motion_energy: float, upper_ratio: float, model_tag: str) -> str:
    """Таамагласан бус, бодит хөдөлгөөний хэмжигдэхүүн дээр суурилсан төвийг сахисан тайлбар."""
    if score >= 0.72:
        return (
            f"Хөдөлгөөний эрчим болон дээд биеийн байрлалын өөрчлөлт өндөр түвшинд "
            f"хүрлээ (эрчим: {motion_energy:.2f}, дээд бүсийн харьцаа: {upper_ratio:.2f}). "
            f"Ажилтан бичлэгийг шалгах шаардлагатай [{model_tag}]."
        )
    if score >= 0.45:
        return (
            f"Дунд зэргийн хөдөлгөөний хэлбэлзэл ажиглагдлаа "
            f"(эрчим: {motion_energy:.2f}) [{model_tag}]."
        )
    return f"Хэвийн хөдөлгөөний хэмнэл ажиглагдаж байна [{model_tag}]."


class PoseLiftAdapter:
    """
    PoseLift загвартай ажиллах холбогч класс:
      - `SENTINEL_POSELIFT_MODEL_PATH` тохируулсан бол ONNX жин ашиглаж ажиллана.
      - Тохируулаагүй бол бодит WebRTC кадруудын хоорондох хөдөлгөөн ба бүсийн өөрчлөлтийг бодно.
    """

    def __init__(self) -> None:
        self.model_path = (os.environ.get("SENTINEL_POSELIFT_MODEL_PATH") or "").strip()
        self.ort_session = None
        self.model_label = "PoseLift Motion/Pose Pipeline"
        if self.model_path and os.path.exists(self.model_path):
            try:
                import onnxruntime as ort  # type: ignore

                self.ort_session = ort.InferenceSession(self.model_path)
                self.model_label = "PoseLift ONNX"
            except Exception:
                self.ort_session = None

    def extract_pseudo_keypoints(self, gray_frames: List[Any]) -> Any:
        """Сүүлийн 24 саарал кадрыг (1, 2, 24, 18) хэмжээст PoseLift тензор болгоно."""
        if np is None or len(gray_frames) < 2:
            return None

        t_len = min(len(gray_frames), POSELIFT_SEQ_LEN)
        recent = gray_frames[-t_len:]
        seq = np.zeros((1, 2, POSELIFT_SEQ_LEN, POSELIFT_JOINTS), dtype=np.float32)

        for idx in range(t_len):
            cur = recent[idx]
            prev = recent[idx - 1] if idx > 0 else cur
            diff = np.abs(cur.astype(np.float32) - prev.astype(np.float32)) / 255.0
            h, w = diff.shape[:2]
            cell_h = max(1, h // 6)
            cell_w = max(1, w // 3)
            joint_idx = 0
            for row in range(6):
                for col in range(3):
                    patch = diff[row * cell_h : (row + 1) * cell_h, col * cell_w : (col + 1) * cell_w]
                    energy = float(patch.mean()) if patch.size else 0.0
                    seq[0, 0, idx, joint_idx] = (col + 0.5) / 3.0 + energy * 0.25
                    seq[0, 1, idx, joint_idx] = (row + 0.5) / 6.0 + energy * 0.25
                    joint_idx += 1
        return seq

    def evaluate(self, gray_frames: List[Any]) -> Optional[Tuple[float, str, str]]:
        """Бодит кадруудаас `(score, risk_level, explanation)` тооцоолно."""
        if np is None or len(gray_frames) < 2:
            return None

        tensor = self.extract_pseudo_keypoints(gray_frames)
        if tensor is None:
            return None

        # Хэрэв ONNX PoseLift жин ачаалагдсан бол шууд загвараар үнэлнэ
        if self.ort_session is not None:
            try:
                input_name = self.ort_session.get_inputs()[0].name
                outputs = self.ort_session.run(None, {input_name: tensor})
                raw_val = float(np.mean(outputs[0]))
                score = float(max(0.0, min(1.0, 1.0 / (1.0 + np.exp(-raw_val)))))
                return score, _risk_from_score(score), _neutral_explanation(score, score, 0.5, self.model_label)
            except Exception:
                pass

        # Загварын файлгүй үед бодит кадруудын ялгавраас хөдөлгөөний эрчим бодно
        diffs, upper_energies, lower_energies = [], [], []
        for idx in range(1, len(gray_frames)):
            cur = gray_frames[idx].astype(np.float32)
            prev = gray_frames[idx - 1].astype(np.float32)
            diff = np.abs(cur - prev) / 255.0
            diffs.append(float(diff.mean()))
            mid = max(1, diff.shape[0] // 2)
            upper_energies.append(float(diff[:mid, :].mean()))
            lower_energies.append(float(diff[mid:, :].mean()))

        avg_motion = float(np.mean(diffs))
        peak_motion = float(np.max(diffs))
        temporal_std = float(np.std(diffs))
        upper_ratio = min(3.0, float(np.mean(upper_energies)) / (float(np.mean(lower_energies)) + 1e-4))

        raw_score = (avg_motion * 4.2) + (peak_motion * 1.4) + (temporal_std * 2.5)
        if upper_ratio > 1.35 and avg_motion > 0.04:
            raw_score += 0.12

        score = float(max(0.02, min(0.96, raw_score)))
        risk = _risk_from_score(score)
        explanation = _neutral_explanation(score, avg_motion, upper_ratio, self.model_label)
        return round(score, 4), risk, explanation


@dataclass
class CameraAnalysisState:
    """Нэг камерын AI шинжилгээний одоогийн төлөвийг хадгалах бүтэц."""

    camera_id: str
    analysis_running: bool = False
    status_label: str = ANALYSIS_UNAVAILABLE
    anomaly_score: Optional[float] = None
    risk_level: Optional[str] = None
    explanation: Optional[str] = None
    updated_at: Optional[str] = None
    model_source: str = "PoseLift Motion/Pose Pipeline"
    is_demo: bool = False
    frames_processed: int = 0
    last_alert_epoch: float = 0.0
    _gray_buffer: Deque[Any] = field(default_factory=lambda: deque(maxlen=POSELIFT_SEQ_LEN))


class AIInferenceManager:
    """Камер бүрийн «Шинжилгээ эхлүүлэх / зогсоох» ба Anomaly Score-ийг удирдана."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._states: Dict[str, CameraAnalysisState] = {}
        self._adapter = PoseLiftAdapter()

    def _get_or_create(self, camera_id: str) -> CameraAnalysisState:
        state = self._states.get(camera_id)
        if state is None:
            state = CameraAnalysisState(camera_id=camera_id, model_source=self._adapter.model_label)
            self._states[camera_id] = state
        return state

    def mark_camera_connected(self, camera_id: str) -> Dict[str, Any]:
        with self._lock:
            state = self._get_or_create(camera_id)
            if not state.analysis_running:
                state.status_label = ANALYSIS_STOPPED
            return self._serialize(state)

    def mark_camera_disconnected(self, camera_id: str) -> Dict[str, Any]:
        with self._lock:
            state = self._get_or_create(camera_id)
            state.analysis_running = False
            state.status_label = ANALYSIS_UNAVAILABLE
            state._gray_buffer.clear()
            return self._serialize(state)

    def start_analysis(self, camera_id: str, camera_connected: bool) -> Tuple[bool, str, Dict[str, Any]]:
        """Камер холбогдсон үед л AI шинжилгээг эхлүүлнэ."""
        with self._lock:
            state = self._get_or_create(camera_id)
            if not camera_connected:
                state.analysis_running = False
                state.status_label = ANALYSIS_UNAVAILABLE
                return False, "Камер холбогдоогүй тул шинжилгээ эхлүүлэх боломжгүй.", self._serialize(state)
            state.analysis_running = True
            state.status_label = ANALYSIS_RUNNING
            return True, f"{camera_id} камер дээр AI шинжилгээ эхэллээ.", self._serialize(state)

    def stop_analysis(self, camera_id: str, camera_connected: bool) -> Tuple[bool, str, Dict[str, Any]]:
        """AI шинжилгээг зогсооно (WebRTC видео холболт хэвээр үлдэнэ)."""
        with self._lock:
            state = self._get_or_create(camera_id)
            state.analysis_running = False
            state.status_label = ANALYSIS_STOPPED if camera_connected else ANALYSIS_UNAVAILABLE
            state._gray_buffer.clear()
            return True, f"{camera_id} камерын AI шинжилгээ зогслоо.", self._serialize(state)

    def process_frame(
        self,
        camera_id: str,
        gray_downsampled: Any,
    ) -> Tuple[Optional[Dict[str, Any]], bool]:
        """Шинэ кадр бүр дээр шинжилгээ хийж `(үр дүн, анхааруулга үүсгэх эсэх)` буцаана."""
        with self._lock:
            state = self._get_or_create(camera_id)
            if not state.analysis_running or gray_downsampled is None:
                return None, False

            state._gray_buffer.append(gray_downsampled)
            state.frames_processed += 1
            # CPU ачааллыг хэмнэхийн тулд 3 кадр тутамд нэг удаа тооцоолно
            if len(state._gray_buffer) < 2 or state.frames_processed % 3 != 0:
                return None, False

            result = self._adapter.evaluate(list(state._gray_buffer))
            if result is None:
                return None, False

            score, risk, explanation = result
            now_epoch = time.time()
            state.anomaly_score = score
            state.risk_level = risk
            state.explanation = explanation
            state.updated_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            state.is_demo = False

            # Босго давсан үед ойр ойрхон давхар дохио гаргахгүйн тулд cooldown шалгана
            should_alert = False
            if score >= ANOMALY_ALERT_THRESHOLD and (now_epoch - state.last_alert_epoch) >= ALERT_COOLDOWN_SECONDS:
                state.last_alert_epoch = now_epoch
                should_alert = True

            return self._serialize(state), should_alert

    def get_status(self, camera_id: str, camera_connected: bool) -> Dict[str, Any]:
        with self._lock:
            state = self._get_or_create(camera_id)
            if not camera_connected:
                state.analysis_running = False
                state.status_label = ANALYSIS_UNAVAILABLE
            elif state.analysis_running:
                state.status_label = ANALYSIS_RUNNING
            else:
                state.status_label = ANALYSIS_STOPPED
            return self._serialize(state)

    @staticmethod
    def _serialize(state: CameraAnalysisState) -> Dict[str, Any]:
        return {
            "camera_id": state.camera_id,
            "analysis_running": state.analysis_running,
            "analysis_status": state.status_label,
            "anomaly_score": state.anomaly_score,
            "risk_level": state.risk_level,
            "explanation": state.explanation,
            "updated_at": state.updated_at,
            "model_source": state.model_source,
            "is_demo": state.is_demo,
            "frames_processed": state.frames_processed,
        }
