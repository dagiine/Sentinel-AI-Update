"""
Утасны камер болон AI шинжилгээтэй холбоотой Backend API дуудагч модуль.

Энэ файл нь Streamlit-ээс FastAPI сервер рүү дараах хүсэлтүүдийг илгээнэ:
  - QR код болон 6 оронтой холболтын сесс үүсгэх / шалгах / цуцлах
  - Холбогдсон утасны камеруудын жагсаалт болон шууд дүрс (JPEG) авах
  - Камер бүрийн AI шинжилгээг эхлүүлэх / зогсоох / Anomaly score унших

Анхаар: Backend сервер ажиллахгүй үед хуурамчаар "Холбогдсон" гэж хэзээ ч харуулахгүй.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple
import requests

# Монгол хэл дээрх холболтын ба шинжилгээний төлөвүүд
STATUS_DISCONNECTED = "Холбогдоогүй"
STATUS_CONNECTING = "Холбогдож байна"
STATUS_CONNECTED = "Холбогдсон"
STATUS_DROPPED = "Салсан"

ANALYSIS_RUNNING = "Шинжилгээ ажиллаж байна"
ANALYSIS_STOPPED = "Шинжилгээ зогссон"
ANALYSIS_UNAVAILABLE = "Камер холбогдоогүй"

REQUEST_TIMEOUT_SECONDS = 4


def is_https_url(url: str) -> bool:
    """Хаяг HTTPS протоколтой эсэхийг шалгана (утасны камер зөвхөн HTTPS дээр асна)."""
    return (url or "").strip().lower().startswith("https://")


def _clean_base(url: str) -> str:
    return (url or "https://localhost:8000").strip().rstrip("/")


def _verify_tls(api_base_url: str, verify_ssl: bool) -> bool:
    """Дотоод сүлжээний self-signed HTTPS туршилтын үед SSL шалгалтыг тохируулна."""
    if not is_https_url(api_base_url):
        return True
    return verify_ssl


def _request_json(
    method: str,
    api_base_url: str,
    path: str,
    verify_ssl: bool = False,
    json_body: Optional[Dict[str, Any]] = None,
    timeout: float = REQUEST_TIMEOUT_SECONDS,
) -> Tuple[Optional[requests.Response], Optional[Dict[str, Any]], Optional[str]]:
    """
    FastAPI сервер рүү HTTP хүсэлт явуулдаг нэгдсэн туслах функц.
    Буцаах утга: `(Response | None, JSON dict | None, Алдааны мессеж | None)`
    """
    base = _clean_base(api_base_url)
    try:
        resp = requests.request(
            method=method,
            url=f"{base}{path}",
            json=json_body,
            timeout=timeout,
            verify=_verify_tls(base, verify_ssl),
        )
        data = resp.json() if resp.content else {}
        return resp, data if isinstance(data, dict) else {}, None
    except requests.exceptions.RequestException as exc:
        return None, None, str(exc)
    except ValueError:
        return None, None, "Серверээс буруу бүтэцтэй JSON хариу ирлээ."


def create_mobile_pairing_session(
    api_base_url: str,
    camera_label: str,
    public_mobile_base_url: str = "",
    verify_ssl: bool = False,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Нэг удаагийн, хугацаатай pairing token болон 6 оронтой код серверээс авна."""
    payload: Dict[str, Any] = {
        "camera_label": (camera_label or "Утасны камер").strip()[:48],
    }
    if public_mobile_base_url.strip():
        payload["public_base_url"] = public_mobile_base_url.strip().rstrip("/")

    resp, data, err = _request_json("POST", api_base_url, "/api/mobile/pair", verify_ssl, payload)
    if err or resp is None:
        return (
            None,
            "Бодит WebRTC/FastAPI backend холбогдоогүй байна. Тохиргоо хэсгээс HTTPS FastAPI серверийг холбоно уу.",
        )
    if not resp.ok:
        return None, f"Холболтын сесс үүсгэхэд HTTP {resp.status_code} алдаа гарлаа."
    return data, None


def get_mobile_pairing_status(
    api_base_url: str,
    pairing_token: str,
    verify_ssl: bool = False,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Утас QR эсвэл кодоор холбогдсон эсэхийг серверээс шалгана."""
    if not pairing_token:
        return None, "Хүчинтэй холболтын сесс олдсонгүй."

    resp, data, err = _request_json(
        "GET", api_base_url, f"/api/mobile/pair/{pairing_token}/status", verify_ssl
    )
    if err or resp is None:
        return None, f"Төлөв шалгах үед сервертэй холбогдсонгүй: {err}"
    if resp.status_code == 404:
        return None, "Холболтын хүсэлтийн хугацаа дууссан эсвэл цуцлагдсан байна."
    if not resp.ok:
        return None, f"Төлөв шалгахад HTTP {resp.status_code} алдаа гарлаа."
    return data, None


def cancel_mobile_pairing(
    api_base_url: str,
    pairing_token: str,
    verify_ssl: bool = False,
) -> Tuple[bool, str]:
    """Идэвхтэй pairing хүсэлтийг цуцална."""
    if not pairing_token:
        return True, "Цонх хаагдлаа."

    resp, _, err = _request_json(
        "DELETE", api_base_url, f"/api/mobile/pairing/{pairing_token}", verify_ssl
    )
    if err or resp is None:
        return True, "Холболтын цонх хаагдлаа."
    if resp.ok or resp.status_code == 404:
        return True, "Утасны холболтын хүсэлт цуцлагдлаа."
    return False, f"Цуцлах хүсэлт амжилтгүй ({resp.status_code})."


def get_mobile_cameras(
    api_base_url: str,
    verify_ssl: bool = False,
) -> Tuple[List[Dict[str, Any]], bool]:
    """Бүртгэгдсэн утасны камеруудыг (CAM-05, CAM-06, ...) серверээс татна."""
    resp, data, err = _request_json(
        "GET", api_base_url, "/api/mobile/cameras", verify_ssl, timeout=2.5
    )
    if err or resp is None or not resp.ok or not data:
        return [], False
    cams = data.get("cameras", [])
    return cams if isinstance(cams, list) else [], True


def disconnect_mobile_camera(
    api_base_url: str,
    camera_id: str,
    verify_ssl: bool = False,
) -> Tuple[bool, str]:
    """Холбогдсон утасны камерыг салгаж WebRTC урсгалыг хаана."""
    resp, _, err = _request_json(
        "POST", api_base_url, f"/api/mobile/disconnect/{camera_id}", verify_ssl
    )
    if err or resp is None:
        return False, f"Сервертэй холбогдож чадсангүй: {err}"
    if resp.ok:
        return True, f"{camera_id} утасны камер салсан төлөвт орлоо."
    return False, f"Салгах үед алдаа гарлаа ({resp.status_code})."


def fetch_mobile_frame(
    api_base_url: str,
    camera_id: str,
    verify_ssl: bool = False,
) -> Optional[bytes]:
    """WebRTC-ээр ирсэн хамгийн сүүлийн 1 JPEG зургийг (preview) авна."""
    base = _clean_base(api_base_url)
    try:
        resp = requests.get(
            f"{base}/api/mobile/frame/{camera_id}",
            timeout=2.0,
            verify=_verify_tls(base, verify_ssl),
        )
        if resp.status_code == 200 and resp.content:
            return resp.content
        return None
    except requests.exceptions.RequestException:
        return None


def start_camera_analysis(
    api_base_url: str,
    camera_id: str,
    verify_ssl: bool = False,
) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
    """Тухайн камер дээр AI шинжилгээ эхлүүлэх хүсэлт илгээнэ."""
    resp, data, err = _request_json(
        "POST", api_base_url, f"/api/cameras/{camera_id}/analysis/start", verify_ssl
    )
    if err or resp is None:
        return False, f"Шинжилгээ эхлүүлэх үед backend-тэй холбогдож чадсангүй: {err}", None
    data = data or {}
    if resp.ok:
        return True, data.get("message", "AI шинжилгээ эхэллээ."), data
    return False, data.get("detail", f"Алдаа ({resp.status_code})"), None


def stop_camera_analysis(
    api_base_url: str,
    camera_id: str,
    verify_ssl: bool = False,
) -> Tuple[bool, str, Optional[Dict[str, Any]]]:
    """Тухайн камерын AI шинжилгээг зогсооно (камерын холболт хэвээр үлдэнэ)."""
    resp, data, err = _request_json(
        "POST", api_base_url, f"/api/cameras/{camera_id}/analysis/stop", verify_ssl
    )
    if err or resp is None:
        return False, f"Шинжилгээ зогсоох үед backend-тэй холбогдож чадсангүй: {err}", None
    data = data or {}
    if resp.ok:
        return True, data.get("message", "AI шинжилгээ зогслоо."), data
    return False, data.get("detail", f"Алдаа ({resp.status_code})"), None


def get_camera_anomaly_score(
    api_base_url: str,
    camera_id: str,
    verify_ssl: bool = False,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Камерын сүүлийн бодит Anomaly Score-ийг серверээс уншина."""
    resp, data, err = _request_json(
        "GET", api_base_url, f"/api/cameras/{camera_id}/anomaly-score", verify_ssl, timeout=2.5
    )
    if err or resp is None:
        return None, err
    if not resp.ok:
        return None, f"HTTP {resp.status_code}"
    return data, None


def set_camera_stream_profile(
    api_base_url: str,
    camera_id: str,
    fps: int,
    width: int,
    height: int,
    verify_ssl: bool = False,
) -> Tuple[bool, str]:
    """Сервер дээрх WebRTC кадрын давтамж (FPS) болон нягтралыг тохируулна."""
    resp, _, err = _request_json(
        "POST",
        api_base_url,
        f"/api/mobile/cameras/{camera_id}/profile",
        verify_ssl,
        json_body={"fps": fps, "width": width, "height": height},
    )
    if err or resp is None:
        return False, str(err)
    if resp.ok:
        return True, f"Чанар шинэчлэгдлээ ({width}x{height}, {fps} FPS)."
    return False, f"HTTP {resp.status_code}"
