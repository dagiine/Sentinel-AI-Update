"""
Mock demonstration data & separated Video Clip store for SENTINEL AI.
Cameras:
  - CAM-01 — Үүд
  - CAM-02 — Гол тавиур
  - CAM-03 — Касс
  - CAM-04 — Агуулах
"""

from __future__ import annotations

from copy import deepcopy
from datetime import datetime
import random
from typing import Any, Dict, List, Tuple

ALERT_DISCLAIMER = (
    "AI-ийн илрүүлэлт нь урьдчилсан дохио бөгөөд эцсийн дүгнэлт биш. Ажилтан бичлэгийг шалгана."
)

MOVEMENT_PATTERNS = [
    "Хөдөлгөөний дараалалд хэвийн бус өөрчлөлт ажиглагдсан.",
    "Гарын байрлал болон хөдөлгөөний үргэлжлэх хугацаанд анхаарал татахуйц хэв маяг илэрсэн.",
    "Хөдөлгөөний хэв маяг сургалтын өгөгдөлд тодорхойлогдсон хэвийн бус жишээтэй төстэй байна.",
]


def get_initial_cameras() -> List[Dict[str, Any]]:
    """Return the 4 store surveillance cameras."""
    return [
        {
            "camera_id": "CAM-01",
            "name": "CAM-01 — Үүд",
            "location": "Үүд",
            "status": "Онлайн",
            "motion_status": "Хэвийн",
            "fps": 25,
            "resolution": "1920x1080",
            "last_frame_time": "2026-12-07 14:35:10",
            "timeline": [
                {"time": "14:10:05", "event": "Орох хэсгийн хэвийн хөдөлгөөн", "score": 0.21, "risk": "Бага"},
                {"time": "14:24:41", "event": "Хаалга орчимд түр зогссон", "score": 0.34, "risk": "Бага"},
            ],
        },
        {
            "camera_id": "CAM-02",
            "name": "CAM-02 — Гол тавиур",
            "location": "Гол тавиур",
            "status": "Онлайн",
            "motion_status": "Анхааруулгатай",
            "fps": 25,
            "resolution": "1920x1080",
            "last_frame_time": "2026-12-07 14:35:12",
            "timeline": [
                {"time": "14:22:18", "event": MOVEMENT_PATTERNS[0], "score": 0.89, "risk": "Өндөр"},
                {"time": "13:52:19", "event": MOVEMENT_PATTERNS[1], "score": 0.72, "risk": "Дунд"},
            ],
        },
        {
            "camera_id": "CAM-03",
            "name": "CAM-03 — Касс",
            "location": "Касс",
            "status": "Онлайн",
            "motion_status": "Хэвийн",
            "fps": 30,
            "resolution": "2560x1440",
            "last_frame_time": "2026-12-07 14:35:14",
            "timeline": [
                {"time": "14:04:50", "event": "Касс орчмын хэвийн дараалал", "score": 0.28, "risk": "Бага"},
            ],
        },
        {
            "camera_id": "CAM-04",
            "name": "CAM-04 — Агуулах",
            "location": "Агуулах",
            "status": "Офлайн",
            "motion_status": "Холболт тасарсан",
            "fps": 0,
            "resolution": "1920x1080",
            "last_frame_time": "2026-12-07 12:10:44",
            "timeline": [
                {"time": "11:40:05", "event": "Бөхийж босох босоо хөдөлгөөн", "score": 0.41, "risk": "Бага"},
            ],
        },
    ]


def get_initial_video_clips() -> Dict[str, Dict[str, Any]]:
    """Separate video clip store linked by `video_clip_id`."""
    return {
        "CLIP-CAM02-114": {
            "clip_id": "CLIP-CAM02-114",
            "camera_id": "CAM-02",
            "camera_name": "CAM-02 — Гол тавиур",
            "source_type": "demo_clip",
            "video_url": "",
            "pre_seconds": 5,
            "post_seconds": 5,
            "event_offset_sec": 5.0,
            "duration_seconds": 13.0,
            "clip_window": "14:22:13 – 14:22:26 (-5с өмнө / +5с дараа)",
            "event_timestamp": "2026-12-07 14:22:18",
        },
        "CLIP-CAM02-113": {
            "clip_id": "CLIP-CAM02-113",
            "camera_id": "CAM-02",
            "camera_name": "CAM-02 — Гол тавиур",
            "source_type": "demo_clip",
            "video_url": "",
            "pre_seconds": 5,
            "post_seconds": 5,
            "event_offset_sec": 5.0,
            "duration_seconds": 13.0,
            "clip_window": "13:52:14 – 13:52:27 (-5с өмнө / +5с дараа)",
            "event_timestamp": "2026-12-07 13:52:19",
        },
        "CLIP-CAM04-112": {
            "clip_id": "CLIP-CAM04-112",
            "camera_id": "CAM-04",
            "camera_name": "CAM-04 — Агуулах",
            "source_type": "unavailable",
            "video_url": "",
            "pre_seconds": 5,
            "post_seconds": 5,
            "event_offset_sec": 5.0,
            "duration_seconds": 0.0,
            "clip_window": "Бичлэгийн файл байхгүй (CAM-04 офлайн)",
            "event_timestamp": "2026-12-07 11:40:05",
        },
        "CLIP-CAM02-111": {
            "clip_id": "CLIP-CAM02-111",
            "camera_id": "CAM-02",
            "camera_name": "CAM-02 — Гол тавиур",
            "source_type": "demo_clip",
            "video_url": "",
            "pre_seconds": 5,
            "post_seconds": 5,
            "event_offset_sec": 5.0,
            "duration_seconds": 13.0,
            "clip_window": "09:15:37 – 09:15:50 (-5с өмнө / +5с дараа)",
            "event_timestamp": "2026-12-07 09:15:42",
        },
        "CLIP-CAM03-110": {
            "clip_id": "CLIP-CAM03-110",
            "camera_id": "CAM-03",
            "camera_name": "CAM-03 — Касс",
            "source_type": "demo_clip",
            "video_url": "",
            "pre_seconds": 5,
            "post_seconds": 5,
            "event_offset_sec": 5.0,
            "duration_seconds": 13.0,
            "clip_window": "19:48:25 – 19:48:38 (-5с өмнө / +5с дараа)",
            "event_timestamp": "2026-12-06 19:48:30",
        },
        "CLIP-CAM01-109": {
            "clip_id": "CLIP-CAM01-109",
            "camera_id": "CAM-01",
            "camera_name": "CAM-01 — Үүд",
            "source_type": "demo_clip",
            "video_url": "",
            "pre_seconds": 5,
            "post_seconds": 5,
            "event_offset_sec": 5.0,
            "duration_seconds": 13.0,
            "clip_window": "17:11:03 – 17:11:16 (-5с өмнө / +5с дараа)",
            "event_timestamp": "2026-12-06 17:11:08",
        },
        "CLIP-CAM02-108": {
            "clip_id": "CLIP-CAM02-108",
            "camera_id": "CAM-02",
            "camera_name": "CAM-02 — Гол тавиур",
            "source_type": "demo_clip",
            "video_url": "",
            "pre_seconds": 5,
            "post_seconds": 5,
            "event_offset_sec": 5.0,
            "duration_seconds": 13.0,
            "clip_window": "14:05:46 – 14:05:59 (-5с өмнө / +5с дараа)",
            "event_timestamp": "2026-12-06 14:05:51",
        },
        "CLIP-CAM03-107": {
            "clip_id": "CLIP-CAM03-107",
            "camera_id": "CAM-03",
            "camera_name": "CAM-03 — Касс",
            "source_type": "demo_clip",
            "video_url": "",
            "pre_seconds": 5,
            "post_seconds": 5,
            "event_offset_sec": 5.0,
            "duration_seconds": 13.0,
            "clip_window": "20:33:09 – 20:33:22 (-5с өмнө / +5с дараа)",
            "event_timestamp": "2026-12-05 20:33:14",
        },
        "CLIP-CAM02-106": {
            "clip_id": "CLIP-CAM02-106",
            "camera_id": "CAM-02",
            "camera_name": "CAM-02 — Гол тавиур",
            "source_type": "demo_clip",
            "video_url": "",
            "pre_seconds": 5,
            "post_seconds": 5,
            "event_offset_sec": 5.0,
            "duration_seconds": 13.0,
            "clip_window": "16:28:42 – 16:28:55 (-5с өмнө / +5с дараа)",
            "event_timestamp": "2026-12-05 16:28:47",
        },
        "CLIP-CAM02-105": {
            "clip_id": "CLIP-CAM02-105",
            "camera_id": "CAM-02",
            "camera_name": "CAM-02 — Гол тавиур",
            "source_type": "demo_clip",
            "video_url": "",
            "pre_seconds": 5,
            "post_seconds": 5,
            "event_offset_sec": 5.0,
            "duration_seconds": 13.0,
            "clip_window": "18:11:58 – 18:12:11 (-5с өмнө / +5с дараа)",
            "event_timestamp": "2026-12-04 18:12:03",
        },
        "CLIP-CAM02-104": {
            "clip_id": "CLIP-CAM02-104",
            "camera_id": "CAM-02",
            "camera_name": "CAM-02 — Гол тавиур",
            "source_type": "demo_clip",
            "video_url": "",
            "pre_seconds": 5,
            "post_seconds": 5,
            "event_offset_sec": 5.0,
            "duration_seconds": 13.0,
            "clip_window": "15:40:24 – 15:40:37 (-5с өмнө / +5с дараа)",
            "event_timestamp": "2026-12-03 15:40:29",
        },
        "CLIP-CAM01-103": {
            "clip_id": "CLIP-CAM01-103",
            "camera_id": "CAM-01",
            "camera_name": "CAM-01 — Үүд",
            "source_type": "demo_clip",
            "video_url": "",
            "pre_seconds": 5,
            "post_seconds": 5,
            "event_offset_sec": 5.0,
            "duration_seconds": 13.0,
            "clip_window": "12:19:39 – 12:19:52 (-5с өмнө / +5с дараа)",
            "event_timestamp": "2026-12-02 12:19:44",
        },
    }


def _build_computed_explanation(
    orientation_count: int,
    hand_duration_sec: float,
    sequence_duration_sec: float,
    ml_score: float,
) -> str:
    """Explain detected pattern strictly from computed movement metrics."""
    score_pct = int(round(ml_score * 100))
    return (
        f"{sequence_duration_sec:.1f} секундийн хугацаанд биеийн чиглэл "
        f"{orientation_count} удаа өөрчлөгдөж, гарын хөдөлгөөн {hand_duration_sec:.1f} секунд "
        f"үргэлжилсэн (AI үнэлгээ: {score_pct}%)."
    )


def get_initial_alerts() -> List[Dict[str, Any]]:
    """Return 12 AI detection records linked to video clips."""
    return [
        {
            "alert_id": "INC-2026-114",
            "timestamp": "2026-12-07 14:22:18",
            "camera_id": "CAM-02",
            "camera_name": "CAM-02 — Гол тавиур",
            "camera_location": "Гол тавиур",
            "video_clip_id": "CLIP-CAM02-114",
            "ml_score": 0.89,
            "logistic_regression_score": 0.84,
            "random_forest_score": 0.92,
            "risk_level": "Өндөр",
            "review_status": "Шалгах шаардлагатай",
            "is_new": True,
            "movement_summary": MOVEMENT_PATTERNS[0],
            "movement_features": {
                "orientation_changes_count": 3,
                "hand_duration_sec": 2.4,
                "sequence_duration_sec": 3.0,
                "body_orientation_changes": "Биеийн чиглэл 3.0 сек дотор 3 удаа (~140°) өөрчлөгдсөн",
                "hand_position_changes": "Гарын байрлал 2.4 сек хугацаанд огцом шилжсэн",
                "movement_sequence": "Зогсолт → Мөр эргүүлэлт → Гар сунгалт → Буцаан таталт",
                "movement_duration": "3.0 секунд",
            },
            "genai_explanation": _build_computed_explanation(3, 2.4, 3.0, 0.89),
            "employee_notes": "",
            "reviewed_at": "",
            "review_history": [],
        },
        {
            "alert_id": "INC-2026-113",
            "timestamp": "2026-12-07 13:52:19",
            "camera_id": "CAM-02",
            "camera_name": "CAM-02 — Гол тавиур",
            "camera_location": "Гол тавиур",
            "video_clip_id": "CLIP-CAM02-113",
            "ml_score": 0.72,
            "logistic_regression_score": 0.68,
            "random_forest_score": 0.75,
            "risk_level": "Дунд",
            "review_status": "Шалгах шаардлагатай",
            "is_new": False,
            "movement_summary": MOVEMENT_PATTERNS[1],
            "movement_features": {
                "orientation_changes_count": 2,
                "hand_duration_sec": 1.9,
                "sequence_duration_sec": 3.0,
                "body_orientation_changes": "Биеийн дээд хэсгийн өнцөг 2 удаа өөрчлөгдсөн",
                "hand_position_changes": "Гарын байрлалд 1.9 сек хугацаанд давтагдсан хэлбэлзэл илэрсэн",
                "movement_sequence": "Удаан шилжилт → Зогсолт → Мөр эргүүлэлт → Гар таталт",
                "movement_duration": "3.0 секунд",
            },
            "genai_explanation": _build_computed_explanation(2, 1.9, 3.0, 0.72),
            "employee_notes": "",
            "reviewed_at": "",
            "review_history": [],
        },
        {
            "alert_id": "INC-2026-112",
            "timestamp": "2026-12-07 11:40:05",
            "camera_id": "CAM-04",
            "camera_name": "CAM-04 — Агуулах",
            "camera_location": "Агуулах",
            "video_clip_id": "CLIP-CAM04-112",
            "ml_score": 0.41,
            "logistic_regression_score": 0.39,
            "random_forest_score": 0.43,
            "risk_level": "Бага",
            "review_status": "Буруу анхааруулга",
            "is_new": False,
            "movement_summary": MOVEMENT_PATTERNS[0],
            "movement_features": {
                "orientation_changes_count": 1,
                "hand_duration_sec": 1.2,
                "sequence_duration_sec": 3.0,
                "body_orientation_changes": "Босоо тэнхлэгийн бөхийлт 1 удаа бүртгэгдсэн",
                "hand_position_changes": "Хоёр гар 1.2 сек хугацаанд доод түвшинд бууж өргөгдсөн",
                "movement_sequence": "Зогсолт → Бөхийх → Босох → Алхалт",
                "movement_duration": "3.0 секунд",
            },
            "genai_explanation": _build_computed_explanation(1, 1.2, 3.0, 0.41),
            "employee_notes": "Хайрцаг өргөж тавьсан хэвийн хөдөлгөөн байсан.",
            "reviewed_at": "2026-12-07 11:46:12",
            "review_history": [
                {
                    "reviewed_at": "2026-12-07 11:46:12",
                    "reviewed_by": "Ээлжийн менежер",
                    "status": "Буруу анхааруулга",
                    "notes": "Хайрцаг өргөж тавьсан хэвийн хөдөлгөөн байсан.",
                }
            ],
        },
        {
            "alert_id": "INC-2026-111",
            "timestamp": "2026-12-07 09:15:42",
            "camera_id": "CAM-02",
            "camera_name": "CAM-02 — Гол тавиур",
            "camera_location": "Гол тавиур",
            "video_clip_id": "CLIP-CAM02-111",
            "ml_score": 0.86,
            "logistic_regression_score": 0.81,
            "random_forest_score": 0.89,
            "risk_level": "Өндөр",
            "review_status": "Баталгаажсан",
            "is_new": False,
            "movement_summary": MOVEMENT_PATTERNS[2],
            "movement_features": {
                "orientation_changes_count": 3,
                "hand_duration_sec": 2.2,
                "sequence_duration_sec": 3.0,
                "body_orientation_changes": "Мөр болон толгойн чиглэл 3 удаа солигдсон",
                "hand_position_changes": "Гарын өнцөг 2.2 сек хугацаанд огцом өөрчлөгдсөн",
                "movement_sequence": "Зогсолт → Эргүүлэлт → Гар сунгалт → Таталт",
                "movement_duration": "3.0 секунд",
            },
            "genai_explanation": _build_computed_explanation(3, 2.2, 3.0, 0.86),
            "employee_notes": "Ээлжийн менежер бичлэгийг нягталж баталгаажуулсан.",
            "reviewed_at": "2026-12-07 09:24:10",
            "review_history": [
                {
                    "reviewed_at": "2026-12-07 09:24:10",
                    "reviewed_by": "Ээлжийн менежер",
                    "status": "Баталгаажсан",
                    "notes": "Ээлжийн менежер бичлэгийг нягталж баталгаажуулсан.",
                }
            ],
        },
        {
            "alert_id": "INC-2026-110",
            "timestamp": "2026-12-06 19:48:30",
            "camera_id": "CAM-03",
            "camera_name": "CAM-03 — Касс",
            "camera_location": "Касс",
            "video_clip_id": "CLIP-CAM03-110",
            "ml_score": 0.78,
            "logistic_regression_score": 0.74,
            "random_forest_score": 0.81,
            "risk_level": "Дунд",
            "review_status": "Баталгаажсан",
            "is_new": False,
            "movement_summary": MOVEMENT_PATTERNS[1],
            "movement_features": {
                "orientation_changes_count": 2,
                "hand_duration_sec": 2.1,
                "sequence_duration_sec": 3.0,
                "body_orientation_changes": "Их биеийн тэнхлэг 2 удаа эргэсэн",
                "hand_position_changes": "Гарын хөдөлгөөний үргэлжлэх хугацаа 2.1 сек болсон",
                "movement_sequence": "Зогсолт → Эргэлт → Гарын байрлалын шилжилт",
                "movement_duration": "3.0 секунд",
            },
            "genai_explanation": _build_computed_explanation(2, 2.1, 3.0, 0.78),
            "employee_notes": "Бичлэгээр нягталж бүртгэсэн.",
            "reviewed_at": "2026-12-06 19:55:02",
            "review_history": [
                {
                    "reviewed_at": "2026-12-06 19:55:02",
                    "reviewed_by": "Ээлжийн менежер",
                    "status": "Баталгаажсан",
                    "notes": "Бичлэгээр нягталж бүртгэсэн.",
                }
            ],
        },
        {
            "alert_id": "INC-2026-109",
            "timestamp": "2026-12-06 17:11:08",
            "camera_id": "CAM-01",
            "camera_name": "CAM-01 — Үүд",
            "camera_location": "Үүд",
            "video_clip_id": "CLIP-CAM01-109",
            "ml_score": 0.64,
            "logistic_regression_score": 0.60,
            "random_forest_score": 0.67,
            "risk_level": "Дунд",
            "review_status": "Буруу анхааруулга",
            "is_new": False,
            "movement_summary": MOVEMENT_PATTERNS[0],
            "movement_features": {
                "orientation_changes_count": 2,
                "hand_duration_sec": 1.5,
                "sequence_duration_sec": 3.0,
                "body_orientation_changes": "Хурдан эргэлт 2 удаа бүртгэгдсэн",
                "hand_position_changes": "Баруун гар 1.5 сек хугацаанд шилжсэн",
                "movement_sequence": "Алхалт → Зогсолт → Эргэлт → Гарын хөдөлгөөн",
                "movement_duration": "3.0 секунд",
            },
            "genai_explanation": _build_computed_explanation(2, 1.5, 3.0, 0.64),
            "employee_notes": "Хэвийн зорчих хөдөлгөөн байсан.",
            "reviewed_at": "2026-12-06 17:18:40",
            "review_history": [
                {
                    "reviewed_at": "2026-12-06 17:18:40",
                    "reviewed_by": "Ээлжийн менежер",
                    "status": "Буруу анхааруулга",
                    "notes": "Хэвийн зорчих хөдөлгөөн байсан.",
                }
            ],
        },
        {
            "alert_id": "INC-2026-108",
            "timestamp": "2026-12-06 14:05:51",
            "camera_id": "CAM-02",
            "camera_name": "CAM-02 — Гол тавиур",
            "camera_location": "Гол тавиур",
            "video_clip_id": "CLIP-CAM02-108",
            "ml_score": 0.91,
            "logistic_regression_score": 0.87,
            "random_forest_score": 0.94,
            "risk_level": "Өндөр",
            "review_status": "Шалгах шаардлагатай",
            "is_new": False,
            "movement_summary": MOVEMENT_PATTERNS[2],
            "movement_features": {
                "orientation_changes_count": 4,
                "hand_duration_sec": 2.6,
                "sequence_duration_sec": 3.0,
                "body_orientation_changes": "Биеийн чиглэл 4 удаа өөрчлөгдсөн",
                "hand_position_changes": "Хоёр гар 2.6 сек хугацаанд төв рүү шилжсэн",
                "movement_sequence": "Хүлээлт → Эргэн харах → Гар сунгалт → Таталт",
                "movement_duration": "3.0 секунд",
            },
            "genai_explanation": _build_computed_explanation(4, 2.6, 3.0, 0.91),
            "employee_notes": "",
            "reviewed_at": "",
            "review_history": [],
        },
        {
            "alert_id": "INC-2026-107",
            "timestamp": "2026-12-05 20:33:14",
            "camera_id": "CAM-03",
            "camera_name": "CAM-03 — Касс",
            "camera_location": "Касс",
            "video_clip_id": "CLIP-CAM03-107",
            "ml_score": 0.35,
            "logistic_regression_score": 0.32,
            "random_forest_score": 0.37,
            "risk_level": "Бага",
            "review_status": "Буруу анхааруулга",
            "is_new": False,
            "movement_summary": MOVEMENT_PATTERNS[1],
            "movement_features": {
                "orientation_changes_count": 1,
                "hand_duration_sec": 1.1,
                "sequence_duration_sec": 3.0,
                "body_orientation_changes": "Эргэлт 1 удаа (~45°)",
                "hand_position_changes": "Хоёр гар цээжний түвшинд 1.1 сек байрласан",
                "movement_sequence": "Зогсолт → Гар өргөлт → Алхалт",
                "movement_duration": "3.0 секунд",
            },
            "genai_explanation": _build_computed_explanation(1, 1.1, 3.0, 0.35),
            "employee_notes": "Хэвийн үйлчлүүлэгч байсан.",
            "reviewed_at": "2026-12-05 20:41:09",
            "review_history": [
                {
                    "reviewed_at": "2026-12-05 20:41:09",
                    "reviewed_by": "Ээлжийн менежер",
                    "status": "Буруу анхааруулга",
                    "notes": "Хэвийн үйлчлүүлэгч байсан.",
                }
            ],
        },
        {
            "alert_id": "INC-2026-106",
            "timestamp": "2026-12-05 16:28:47",
            "camera_id": "CAM-02",
            "camera_name": "CAM-02 — Гол тавиур",
            "camera_location": "Гол тавиур",
            "video_clip_id": "CLIP-CAM02-106",
            "ml_score": 0.82,
            "logistic_regression_score": 0.79,
            "random_forest_score": 0.85,
            "risk_level": "Өндөр",
            "review_status": "Баталгаажсан",
            "is_new": False,
            "movement_summary": MOVEMENT_PATTERNS[0],
            "movement_features": {
                "orientation_changes_count": 3,
                "hand_duration_sec": 2.3,
                "sequence_duration_sec": 3.0,
                "body_orientation_changes": "Их бие 2.5 сек дотор 3 удаа эргэсэн",
                "hand_position_changes": "Баруун гар 2.3 сек хугацаанд хажуу тийш шилжсэн",
                "movement_sequence": "Харах → Гар сунгах → Бие эргүүлэх",
                "movement_duration": "3.0 секунд",
            },
            "genai_explanation": _build_computed_explanation(3, 2.3, 3.0, 0.82),
            "employee_notes": "Менежер шалгаж бүртгэсэн.",
            "reviewed_at": "2026-12-05 16:36:20",
            "review_history": [
                {
                    "reviewed_at": "2026-12-05 16:36:20",
                    "reviewed_by": "Ээлжийн менежер",
                    "status": "Баталгаажсан",
                    "notes": "Менежер шалгаж бүртгэсэн.",
                }
            ],
        },
        {
            "alert_id": "INC-2026-105",
            "timestamp": "2026-12-04 18:12:03",
            "camera_id": "CAM-02",
            "camera_name": "CAM-02 — Гол тавиур",
            "camera_location": "Гол тавиур",
            "video_clip_id": "CLIP-CAM02-105",
            "ml_score": 0.58,
            "logistic_regression_score": 0.55,
            "random_forest_score": 0.61,
            "risk_level": "Дунд",
            "review_status": "Буруу анхааруулга",
            "is_new": False,
            "movement_summary": MOVEMENT_PATTERNS[1],
            "movement_features": {
                "orientation_changes_count": 2,
                "hand_duration_sec": 1.6,
                "sequence_duration_sec": 3.0,
                "body_orientation_changes": "Толгойн чиглэл 2 удаа солигдсон",
                "hand_position_changes": "Гар 1.6 сек хугацаанд доошилсон",
                "movement_sequence": "Зогсолт → Бөхийлт → Холдох",
                "movement_duration": "3.0 секунд",
            },
            "genai_explanation": _build_computed_explanation(2, 1.6, 3.0, 0.58),
            "employee_notes": "Үнийн шошго шалгаж байсан хэвийн хөдөлгөөн.",
            "reviewed_at": "2026-12-04 18:20:00",
            "review_history": [
                {
                    "reviewed_at": "2026-12-04 18:20:00",
                    "reviewed_by": "Ээлжийн менежер",
                    "status": "Буруу анхааруулга",
                    "notes": "Үнийн шошго шалгаж байсан хэвийн хөдөлгөөн.",
                }
            ],
        },
        {
            "alert_id": "INC-2026-104",
            "timestamp": "2026-12-03 15:40:29",
            "camera_id": "CAM-02",
            "camera_name": "CAM-02 — Гол тавиур",
            "camera_location": "Гол тавиур",
            "video_clip_id": "CLIP-CAM02-104",
            "ml_score": 0.87,
            "logistic_regression_score": 0.83,
            "random_forest_score": 0.90,
            "risk_level": "Өндөр",
            "review_status": "Баталгаажсан",
            "is_new": False,
            "movement_summary": MOVEMENT_PATTERNS[0],
            "movement_features": {
                "orientation_changes_count": 3,
                "hand_duration_sec": 2.5,
                "sequence_duration_sec": 3.0,
                "body_orientation_changes": "Их бие 3 удаа чиглэл сольсон",
                "hand_position_changes": "Гарын байрлал 2.5 сек шилжсэн",
                "movement_sequence": "Зогсолт → Эргэж харах → Гараа татах → Алхах",
                "movement_duration": "3.0 секунд",
            },
            "genai_explanation": _build_computed_explanation(3, 2.5, 3.0, 0.87),
            "employee_notes": "Шалгаж баталгаажуулсан.",
            "reviewed_at": "2026-12-03 15:49:11",
            "review_history": [
                {
                    "reviewed_at": "2026-12-03 15:49:11",
                    "reviewed_by": "Ээлжийн менежер",
                    "status": "Баталгаажсан",
                    "notes": "Шалгаж баталгаажуулсан.",
                }
            ],
        },
        {
            "alert_id": "INC-2026-103",
            "timestamp": "2026-12-02 12:19:44",
            "camera_id": "CAM-01",
            "camera_name": "CAM-01 — Үүд",
            "camera_location": "Үүд",
            "video_clip_id": "CLIP-CAM01-103",
            "ml_score": 0.33,
            "logistic_regression_score": 0.30,
            "random_forest_score": 0.36,
            "risk_level": "Бага",
            "review_status": "Буруу анхааруулга",
            "is_new": False,
            "movement_summary": MOVEMENT_PATTERNS[2],
            "movement_features": {
                "orientation_changes_count": 1,
                "hand_duration_sec": 1.0,
                "sequence_duration_sec": 3.0,
                "body_orientation_changes": "180° эргэлт 1 удаа",
                "hand_position_changes": "Гар биеийн дагуу 1.0 сек хэвийн хөдөлгөөнтэй",
                "movement_sequence": "Алхалт → Зогсолт → Буцах алхалт",
                "movement_duration": "3.0 секунд",
            },
            "genai_explanation": _build_computed_explanation(1, 1.0, 3.0, 0.33),
            "employee_notes": "Буцаж эргэсэн хэвийн хөдөлгөөн.",
            "reviewed_at": "2026-12-02 12:25:18",
            "review_history": [
                {
                    "reviewed_at": "2026-12-02 12:25:18",
                    "reviewed_by": "Ээлжийн менежер",
                    "status": "Буруу анхааруулга",
                    "notes": "Буцаж эргэсэн хэвийн хөдөлгөөн.",
                }
            ],
        },
    ]


def create_simulated_alert(
    camera_id: str,
    camera_location: str,
    existing_count: int,
    camera_status: str = "Онлайн",
    camera_name: str | None = None,
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """Create separated AI detection + linked video clip pair."""
    now_dt = datetime.now()
    now_str = now_dt.strftime("%Y-%m-%d %H:%M:%S")
    next_num = 115 + existing_count
    clip_id = f"CLIP-{camera_id.replace('-', '')}-{next_num}"
    full_cam_name = camera_name or f"{camera_id} — {camera_location}"

    lr_score = round(random.uniform(0.76, 0.88), 2)
    rf_score = round(random.uniform(0.81, 0.94), 2)
    combined = round((lr_score * 0.4 + rf_score * 0.6), 2)
    risk = "Өндөр" if combined >= 0.80 else "Дунд"
    orientation_cnt = random.choice([2, 3, 4])
    hand_dur = round(random.uniform(1.8, 2.7), 1)
    pattern_text = MOVEMENT_PATTERNS[existing_count % len(MOVEMENT_PATTERNS)]

    video_clip = {
        "clip_id": clip_id,
        "camera_id": camera_id,
        "camera_name": full_cam_name,
        "source_type": "unavailable" if camera_status == "Офлайн" else "demo_clip",
        "video_url": "",
        "pre_seconds": 5,
        "post_seconds": 5,
        "event_offset_sec": 5.0,
        "duration_seconds": 0.0 if camera_status == "Офлайн" else 13.0,
        "clip_window": (
            f"Бичлэгийн файл байхгүй ({camera_id} офлайн)"
            if camera_status == "Офлайн"
            else f"{now_dt.strftime('%H:%M:%S')} орчим (-5с өмнө / +5с дараа)"
        ),
        "event_timestamp": now_str,
    }

    alert = {
        "alert_id": f"INC-2026-{next_num}",
        "timestamp": now_str,
        "camera_id": camera_id,
        "camera_name": full_cam_name,
        "camera_location": camera_location,
        "video_clip_id": clip_id,
        "ml_score": combined,
        "logistic_regression_score": lr_score,
        "random_forest_score": rf_score,
        "risk_level": risk,
        "review_status": "Шалгах шаардлагатай",
        "is_new": True,
        "movement_summary": pattern_text,
        "movement_features": {
            "orientation_changes_count": orientation_cnt,
            "hand_duration_sec": hand_dur,
            "sequence_duration_sec": 3.0,
            "body_orientation_changes": f"Биеийн чиглэл 3.0 сек дотор {orientation_cnt} удаа өөрчлөгдсөн",
            "hand_position_changes": f"Гарын шилжилт {hand_dur:.1f} сек үргэлжилсэн",
            "movement_sequence": "Зогсолт → Мөр эргүүлэлт → Гарын байрлалын шилжилт",
            "movement_duration": "3.0 секунд",
        },
        "genai_explanation": _build_computed_explanation(orientation_cnt, hand_dur, 3.0, combined),
        "employee_notes": "",
        "reviewed_at": "",
        "review_history": [],
    }

    return alert, video_clip


def compute_statistics(alerts: List[Dict[str, Any]]) -> Dict[str, int]:
    """Compute summary counts from alert records."""
    return {
        "total_alerts": len(alerts),
        "pending_reviews": sum(1 for a in alerts if a["review_status"] == "Шалгах шаардлагатай"),
        "verified_incidents": sum(1 for a in alerts if a["review_status"] == "Баталгаажсан"),
        "false_alerts": sum(1 for a in alerts if a["review_status"] == "Буруу анхааруулга"),
        "high_risk": sum(1 for a in alerts if a["risk_level"] == "Өндөр"),
        "medium_risk": sum(1 for a in alerts if a["risk_level"] == "Дунд"),
        "low_risk": sum(1 for a in alerts if a["risk_level"] == "Бага"),
    }


def get_cloned_initial_state() -> Dict[str, Any]:
    """Return fresh deep-copied mock state for session initialization."""
    return {
        "alerts": deepcopy(get_initial_alerts()),
        "cameras": deepcopy(get_initial_cameras()),
        "video_clips": deepcopy(get_initial_video_clips()),
    }
