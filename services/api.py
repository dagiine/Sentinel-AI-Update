"""
Backend API integration service for SENTINEL AI.
Designed to connect to a FastAPI backend while running cleanly in Mock mode
during frontend prototype development.

Expected FastAPI endpoints:
  - GET  /api/alerts
  - GET  /api/alerts/{alert_id}
  - GET  /api/clips/{clip_id}
  - GET  /api/statistics
  - GET  /api/cameras
  - POST /api/alerts/{alert_id}/review
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple
import requests

from services.mock_data import compute_statistics

DEFAULT_API_BASE_URL = "http://localhost:8000"
REQUEST_TIMEOUT_SECONDS = 5


def _build_url(api_base_url: str, path: str) -> str:
    base = (api_base_url or DEFAULT_API_BASE_URL).strip().rstrip("/")
    return f"{base}{path}"


def check_backend_health(api_base_url: str) -> Tuple[bool, str]:
    """
    Test real connectivity to the FastAPI backend.
    Never fakes a successful response when unreachable.
    """
    url = _build_url(api_base_url, "/api/statistics")
    try:
        resp = requests.get(url, timeout=REQUEST_TIMEOUT_SECONDS)
        if resp.ok:
            return True, f"Backend холболт амжилттай ({resp.status_code})"
        return False, f"Backend HTTP алдаа буцаалаа: {resp.status_code}"
    except requests.exceptions.ConnectionError:
        return False, f"Холбогдож чадсангүй: {url} хаяг дээр FastAPI сервер ажиллаагүй байна."
    except requests.exceptions.Timeout:
        return False, f"Хүлээлгийн хугацаа дууслаа ({REQUEST_TIMEOUT_SECONDS} сек)."
    except requests.exceptions.RequestException as exc:
        return False, f"Сүлжээний алдаа: {exc}"


def get_alerts(
    mode: str,
    api_base_url: str,
    local_alerts: List[Dict[str, Any]],
) -> Tuple[Optional[List[Dict[str, Any]]], Optional[str]]:
    """Fetch AI detections from Mock state or FastAPI GET /api/alerts."""
    if mode != "api":
        return local_alerts, None

    url = _build_url(api_base_url, "/api/alerts")
    try:
        resp = requests.get(url, timeout=REQUEST_TIMEOUT_SECONDS)
        resp.raise_for_status()
        payload = resp.json()
        if isinstance(payload, dict) and "alerts" in payload:
            return payload["alerts"], None
        if isinstance(payload, list):
            return payload, None
        return None, "API-аас буруу бүтэцтэй өгөгдөл ирлээ (/api/alerts)."
    except requests.exceptions.RequestException as exc:
        return None, f"GET /api/alerts алдаа: {exc}"
    except ValueError:
        return None, "GET /api/alerts JSON уншихад алдаа гарлаа."


def get_alert_details(
    alert_id: str,
    mode: str,
    api_base_url: str,
    local_alerts: List[Dict[str, Any]],
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Fetch single AI detection from Mock state or FastAPI GET /api/alerts/{alert_id}."""
    if mode != "api":
        match = next((a for a in local_alerts if a["alert_id"] == alert_id), None)
        if match is None:
            return None, f"{alert_id} дугаартай анхааруулга олдсонгүй."
        return match, None

    url = _build_url(api_base_url, f"/api/alerts/{alert_id}")
    try:
        resp = requests.get(url, timeout=REQUEST_TIMEOUT_SECONDS)
        resp.raise_for_status()
        return resp.json(), None
    except requests.exceptions.RequestException as exc:
        return None, f"GET /api/alerts/{alert_id} алдаа: {exc}"
    except ValueError:
        return None, f"GET /api/alerts/{alert_id} JSON уншихад алдаа гарлаа."


def get_video_clip(
    alert: Dict[str, Any],
    mode: str,
    api_base_url: str,
    local_video_clips: Dict[str, Dict[str, Any]],
) -> Optional[Dict[str, Any]]:
    """
    Resolve separate video clip metadata linked via `video_clip_id`.
    Never fabricates footage if clip is missing or unreachable.
    """
    clip_id = alert.get("video_clip_id")
    if not clip_id:
        return None

    if mode != "api":
        return local_video_clips.get(clip_id)

    url = _build_url(api_base_url, f"/api/clips/{clip_id}")
    try:
        resp = requests.get(url, timeout=REQUEST_TIMEOUT_SECONDS)
        resp.raise_for_status()
        return resp.json()
    except (requests.exceptions.RequestException, ValueError):
        return None


def get_statistics(
    mode: str,
    api_base_url: str,
    local_alerts: List[Dict[str, Any]],
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Fetch statistics from Mock state or FastAPI GET /api/statistics."""
    if mode != "api":
        return compute_statistics(local_alerts), None

    url = _build_url(api_base_url, "/api/statistics")
    try:
        resp = requests.get(url, timeout=REQUEST_TIMEOUT_SECONDS)
        resp.raise_for_status()
        return resp.json(), None
    except requests.exceptions.RequestException as exc:
        return None, f"GET /api/statistics алдаа: {exc}"
    except ValueError:
        return None, "GET /api/statistics JSON уншихад алдаа гарлаа."


def get_cameras(
    mode: str,
    api_base_url: str,
    local_cameras: List[Dict[str, Any]],
) -> Tuple[Optional[List[Dict[str, Any]]], Optional[str]]:
    """Fetch camera statuses from Mock state or FastAPI GET /api/cameras."""
    if mode != "api":
        return local_cameras, None

    url = _build_url(api_base_url, "/api/cameras")
    try:
        resp = requests.get(url, timeout=REQUEST_TIMEOUT_SECONDS)
        resp.raise_for_status()
        payload = resp.json()
        if isinstance(payload, dict) and "cameras" in payload:
            return payload["cameras"], None
        if isinstance(payload, list):
            return payload, None
        return None, "API-аас буруу бүтэцтэй өгөгдөл ирлээ (/api/cameras)."
    except requests.exceptions.RequestException as exc:
        return None, f"GET /api/cameras алдаа: {exc}"
    except ValueError:
        return None, "GET /api/cameras JSON уншихад алдаа гарлаа."


def post_alert_review(
    alert_id: str,
    review_status: str,
    employee_notes: str,
    mode: str,
    api_base_url: str,
    local_alerts: List[Dict[str, Any]],
) -> Tuple[bool, str]:
    """Update review status, employee notes, review timestamp, and review history."""
    reviewed_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    history_entry = {
        "reviewed_at": reviewed_at,
        "reviewed_by": "Ээлжийн менежер",
        "status": review_status,
        "notes": employee_notes,
    }

    if mode != "api":
        for alert in local_alerts:
            if alert["alert_id"] == alert_id:
                alert["review_status"] = review_status
                alert["employee_notes"] = employee_notes
                alert["is_new"] = False
                alert["reviewed_at"] = reviewed_at
                alert.setdefault("review_history", []).insert(0, history_entry)
                return True, f"{alert_id} шалгалт хадгалагдлаа ({reviewed_at})."
        return False, f"{alert_id} анхааруулга олдсонгүй."

    url = _build_url(api_base_url, f"/api/alerts/{alert_id}/review")
    payload = {
        "review_status": review_status,
        "employee_notes": employee_notes,
        "reviewed_by": "Ээлжийн менежер",
        "reviewed_at": reviewed_at,
    }
    try:
        resp = requests.post(url, json=payload, timeout=REQUEST_TIMEOUT_SECONDS)
        resp.raise_for_status()
        for alert in local_alerts:
            if alert["alert_id"] == alert_id:
                alert["review_status"] = review_status
                alert["employee_notes"] = employee_notes
                alert["is_new"] = False
                alert["reviewed_at"] = reviewed_at
                alert.setdefault("review_history", []).insert(0, history_entry)
                break
        return True, f"Backend дээр {alert_id} амжилттай хадгалагдлаа ({reviewed_at})."
    except requests.exceptions.RequestException as exc:
        return False, f"POST /api/alerts/{alert_id}/review алдаа: {exc}"
