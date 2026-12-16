"""
SENTINEL AI — Програмын үндсэн эхлэлийн файл (Main Entry Point)

Энэ файл нь:
  1. Хуудасны өнгө загварыг (`styles/custom.css`) ачаална.
  2. Анхны төлөвийн хувьсагчуудыг (`st.session_state`) бэлтгэнэ.
  3. Зүүн талын цэс (`sidebar`) болон сонгосон хуудсыг дэлгэцэд харуулна.

Ажиллуулах команд:
    streamlit run app.py
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict
import streamlit as st

from components.sidebar import render_sidebar
from pages import alerts, dashboard, incident_details, monitoring, reports, settings
from services.api import DEFAULT_API_BASE_URL
from services.mock_data import get_cloned_initial_state


def load_custom_css() -> None:
    """Цайвар enterprise загварын CSS файлыг уншиж хуудсанд суулгана."""
    css_path = Path(__file__).parent / "styles" / "custom.css"
    if css_path.exists():
        css_content = css_path.read_text(encoding="utf-8")
        st.markdown(f"<style>{css_content}</style>", unsafe_allow_html=True)


def init_session_state() -> None:
    """Програм анх нээгдэхэд шаардлагатай бүх төлөвийг анхны утгаар нь бэлтгэнэ."""
    # Демо камер, анхааруулга, видео клипийн анхны өгөгдөл
    if (
        "alerts" not in st.session_state
        or "cameras" not in st.session_state
        or "video_clips" not in st.session_state
    ):
        initial = get_cloned_initial_state()
        st.session_state["alerts"] = initial["alerts"]
        st.session_state["cameras"] = initial["cameras"]
        st.session_state["video_clips"] = initial["video_clips"]

    # Бусад хуудас болон холболтын анхны утгууд
    default_values: Dict[str, Any] = {
        "current_page": "dashboard",
        "selected_camera_id": st.session_state["cameras"][0]["camera_id"],
        "selected_alert_id": st.session_state["alerts"][0]["alert_id"],
        "seen_popup_alert_ids": [],
        "active_popup_alert_id": None,
        "toasted_alert_ids": [],
        "data_mode": "mock",
        "api_base_url": DEFAULT_API_BASE_URL,
        "api_connected": False,
        "open_phone_dialog": False,
        "phone_pairing_session": None,
        "phone_pairing_error": None,
        "streaming_backend_enabled": False,
        "public_mobile_url": "",
        "verify_ssl": False,
    }
    for key, value in default_values.items():
        if key not in st.session_state:
            st.session_state[key] = value


def main() -> None:
    """Хуудасны тохиргоо хийж, цэс болон идэвхтэй хуудсыг зурна."""
    st.set_page_config(
        page_title="SENTINEL AI — Камерын хяналт",
        page_icon="🛡️",
        layout="wide",
        initial_sidebar_state="expanded",
    )

    load_custom_css()
    init_session_state()
    render_sidebar()

    # Цэсний нэр -> Тухайн хуудсыг зурах функц
    page_routes = {
        "dashboard": dashboard.render,
        "monitoring": monitoring.render,
        "alerts": alerts.render,
        "incident_details": incident_details.render,
        "reports": reports.render,
        "settings": settings.render,
    }

    active_page = st.session_state.get("current_page", "dashboard")
    render_fn = page_routes.get(active_page, dashboard.render)
    render_fn()

    # Хуудасны доод талын санамж бичиг
    st.markdown(
        """
        <div style="margin-top:24px; padding-top:10px; border-top:1px solid #E1E6EC;
                    font-size:0.75rem; color:#697586; display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px;">
          <span>SENTINEL AI • AI-ийн илрүүлэлт нь урьдчилсан дохио бөгөөд эцсийн дүгнэлт биш. Ажилтан бичлэгийг шалгана.</span>
          <span>Демо горим: Жишээ өгөгдөл</span>
        </div>
        """,
        unsafe_allow_html=True,
    )


if __name__ == "__main__":
    main()
