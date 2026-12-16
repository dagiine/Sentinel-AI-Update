"""
Right-side compact Alert Panel ('Анхааруулга') component for SENTINEL AI.
Displays scannable alerts with one clear primary action ('Бичлэг үзэж шалгах')
to keep the homepage uncluttered for store staff.
"""

from __future__ import annotations

import html
from typing import Any, Dict, List
import streamlit as st

from components.incident_card import (
    get_risk_tag_html,
    get_status_tag_html,
)
from services.mock_data import ALERT_DISCLAIMER


def render_alert_panel(
    alerts: List[Dict[str, Any]],
    mode: str,
    api_base_url: str,
    local_alerts: List[Dict[str, Any]],
    key_prefix: str = "panel",
) -> None:
    """Render the right-side clean scrollable 'Анхааруулга' panel."""
    del mode, api_base_url, local_alerts  # Kept in signature for caller compatibility
    ordered = sorted(
        alerts,
        key=lambda a: (
            0 if a.get("review_status") == "Шалгах шаардлагатай" else 1,
            -int(a["timestamp"].replace("-", "").replace(" ", "").replace(":", "")),
        ),
    )

    pending_count = sum(1 for a in ordered if a["review_status"] == "Шалгах шаардлагатай")

    st.markdown(
        f"""
        <div class="sg-panel" style="margin-bottom:8px; padding:10px 12px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span style="font-size:0.9rem; font-weight:700; color:#1E3A5F;">Анхааруулга</span>
            <span class="sg-tag sg-tag-warning">Шалгах: {pending_count}</span>
          </div>
          <div style="font-size:0.74rem; color:#697586; margin-top:2px;">
            Шинэ болон шалгагдаагүй дохионууд эхэнд харагдана
          </div>
        </div>
        """,
        unsafe_allow_html=True,
    )

    if not ordered:
        st.info("Одоогоор анхааруулга бүртгэгдээгүй байна.")
        return

    with st.container(height=540, border=False):
        for alert in ordered:
            score_pct = int(round(float(alert["ml_score"]) * 100))
            status = alert["review_status"]
            risk = alert["risk_level"]
            cam_label = alert.get("camera_name") or f"{alert['camera_id']} — {alert['camera_location']}"

            if status == "Баталгаажсан":
                row_cls = "sg-alert-row sg-alert-row-verified"
            elif status == "Буруу анхааруулга":
                row_cls = "sg-alert-row sg-alert-row-false"
            elif risk == "Өндөр":
                row_cls = "sg-alert-row sg-alert-row-critical"
            else:
                row_cls = "sg-alert-row sg-alert-row-warning"

            new_tag = (
                '<span class="sg-tag sg-tag-critical" style="margin-right:4px;">Шинэ</span>'
                if alert.get("is_new") and status == "Шалгах шаардлагатай"
                else ""
            )

            st.markdown(
                f"""
                <div class="{row_cls}">
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; margin-bottom:4px;">
                    <span class="sg-mono" style="font-size:0.78rem; font-weight:700; color:#1E3A5F;">
                      {new_tag}{html.escape(alert['alert_id'])}
                    </span>
                    {get_risk_tag_html(risk)}
                  </div>
                  <div class="sg-alert-meta">
                    <div><strong>Камер:</strong> {html.escape(cam_label)}</div>
                    <div><strong>Цаг:</strong> <span class="sg-mono">{html.escape(alert['timestamp'])}</span> • <strong>AI:</strong> <span class="sg-mono">{score_pct}%</span></div>
                    <div style="margin-top:3px;">{html.escape(alert['movement_summary'])}</div>
                    <div style="margin-top:4px;">{get_status_tag_html(status)}</div>
                  </div>
                </div>
                """,
                unsafe_allow_html=True,
            )

            if st.button(
                "Бичлэг үзэж шалгах",
                key=f"{key_prefix}_inspect_{alert['alert_id']}",
                type="primary" if status == "Шалгах шаардлагатай" else "secondary",
                use_container_width=True,
            ):
                st.session_state["selected_alert_id"] = alert["alert_id"]
                st.session_state["selected_camera_id"] = alert["camera_id"]
                st.session_state["active_popup_alert_id"] = None
                st.session_state["current_page"] = "incident_details"
                st.rerun()

    st.markdown(
        f'<div class="sg-disclaimer">{html.escape(ALERT_DISCLAIMER)}</div>',
        unsafe_allow_html=True,
    )
