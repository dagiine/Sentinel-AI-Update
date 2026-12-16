"""
Simple, clean sidebar navigation component for SENTINEL AI.
Menu items:
  - Нүүр хуудас
  - Камерын хяналт
  - Анхааруулга
  - Үйл явдлын түүх
  - Тайлан
  - Тохиргоо
Footer:
  - SMART STORE — Салбар 01
  - Системийн төлөв
  - Ээлжийн менежер
"""

from __future__ import annotations

import streamlit as st

NAV_ITEMS = [
    {"key": "dashboard", "label": "Нүүр хуудас"},
    {"key": "monitoring", "label": "Камерын хяналт"},
    {"key": "alerts", "label": "Анхааруулга"},
    {"key": "incident_details", "label": "Үйл явдлын түүх"},
    {"key": "reports", "label": "Тайлан"},
    {"key": "settings", "label": "Тохиргоо"},
]


def render_sidebar() -> None:
    """Render the clean left navigation sidebar."""
    with st.sidebar:
        st.markdown(
            """
            <div class="sg-brand-header">
              <div class="sg-brand-title">SENTINEL AI</div>
              <div class="sg-brand-subtitle">Дэлгүүрийн хяналтын систем</div>
            </div>
            """,
            unsafe_allow_html=True,
        )

        current_page = st.session_state.get("current_page", "dashboard")
        pending_count = sum(
            1
            for a in st.session_state.get("alerts", [])
            if a.get("review_status") == "Шалгах шаардлагатай"
        )

        for item in NAV_ITEMS:
            is_active = current_page == item["key"]
            label = item["label"]
            if item["key"] == "alerts" and pending_count > 0:
                label = f"{label} ({pending_count})"

            if st.button(
                label,
                key=f"nav_{item['key']}",
                type="primary" if is_active else "secondary",
                use_container_width=True,
            ):
                st.session_state["current_page"] = item["key"]
                st.rerun()

        mode = st.session_state.get("data_mode", "mock")
        api_ok = st.session_state.get("api_connected", False)

        if mode == "mock":
            dot_cls = "sg-dot-mock"
            status_text = "Демо горим"
        elif api_ok:
            dot_cls = "sg-dot-online"
            status_text = "API холбогдсон"
        else:
            dot_cls = "sg-dot-offline"
            status_text = "API холбогдоогүй"

        st.markdown(
            f"""
            <div class="sg-sidebar-footer">
              <div style="font-weight:700; color:#1E3A5F; margin-bottom:6px;">SMART STORE — Салбар 01</div>
              <div>
                <span class="sg-dot {dot_cls}"></span>
                <span>Системийн төлөв: <strong style="color:#202B38;">{status_text}</strong></span>
              </div>
              <div style="margin-top:4px;">Ээлжийн менежер</div>
            </div>
            """,
            unsafe_allow_html=True,
        )
