"""
Clean 16:9 CCTV & WebRTC Smartphone Camera Viewport Component for SENTINEL AI.
Displays Camera ID, Device/Location name, Online/Offline/Connection status,
Last connected timestamp, 16:9 Live Preview (or explicit Disconnected/Demo state),
AI Analysis status, and authoritative Anomaly Score (never fabricated).
"""

from __future__ import annotations

import base64
from datetime import datetime
import html
from typing import Any, Dict, Optional
import streamlit as st


def _analysis_badge_html(analysis_status: str) -> str:
    if analysis_status == "Шинжилгээ ажиллаж байна":
        return '<span class="sg-tag sg-tag-verified">Шинжилгээ ажиллаж байна</span>'
    if analysis_status == "Шинжилгээ зогссон":
        return '<span class="sg-tag sg-tag-warning">Шинжилгээ зогссон</span>'
    return '<span class="sg-tag sg-tag-neutral">Камер холбогдоогүй</span>'


def _risk_badge_html(risk: Optional[str]) -> str:
    if risk == "Өндөр":
        return '<span class="sg-tag sg-tag-critical">Өндөр эрсдэл</span>'
    if risk == "Дунд":
        return '<span class="sg-tag sg-tag-warning">Дунд эрсдэл</span>'
    if risk == "Бага":
        return '<span class="sg-tag sg-tag-info">Бага эрсдэл</span>'
    return '<span class="sg-tag sg-tag-neutral">—</span>'


def render_camera_view(
    camera: Dict[str, Any],
    is_selected: bool = False,
    has_active_alert: bool = False,
    large: bool = False,
    show_expand_button: bool = True,
    live_frame_bytes: Optional[bytes] = None,
    key_prefix: str = "cam",
) -> None:
    """Render a clean 16:9 CCTV or WebRTC smartphone camera card."""
    is_mobile = bool(camera.get("is_mobile", False))
    conn_status = camera.get("connection_status")
    is_online = camera.get("status") == "Онлайн" and conn_status != "Салсан"
    now_display = (
        camera.get("last_frame_time") or camera.get("last_connected_at")
        if is_mobile and (camera.get("last_frame_time") or camera.get("last_connected_at"))
        else datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    )
    cam_title = camera.get("name") or f"{camera['camera_id']} — {camera['location']}"
    device_name = camera.get("device_name") or camera.get("location") or "Утасны төхөөрөмж"

    frame_cls = "sg-cam-frame"
    if has_active_alert and is_online:
        frame_cls += " sg-cam-frame-alert"
    elif is_selected:
        frame_cls += " sg-cam-frame-selected"

    min_h_style = "min-height: 290px;" if large else ""

    if is_mobile:
        conn_label = "Холбогдсон" if is_online else "Салсан"
        conn_badge = (
            f'<span style="color:#DFF6EA; font-weight:600;">● {conn_label}</span>'
            if is_online
            else f'<span style="color:#FAD4D4; font-weight:600;">● {conn_label}</span>'
        )
    else:
        conn_badge = (
            '<span style="color:#DFF6EA; font-weight:600;">● Онлайн</span>'
            if is_online
            else '<span style="color:#FAD4D4; font-weight:600;">● Офлайн</span>'
        )

    if not is_online:
        state_tag = (
            '<span class="sg-tag sg-tag-neutral">Салсан</span>'
            if is_mobile
            else '<span class="sg-tag sg-tag-neutral">Холболтгүй</span>'
        )
    elif has_active_alert:
        state_tag = '<span class="sg-tag sg-tag-critical">Анхааруулгатай</span>'
    else:
        state_tag = '<span class="sg-tag sg-tag-verified">Хэвийн</span>'

    if is_mobile and is_online and live_frame_bytes:
        b64_jpg = base64.b64encode(live_frame_bytes).decode("ascii")
        viewport_html = (
            f'<div class="sg-cam-viewport-live" style="{min_h_style}">'
            f'<img src="data:image/jpeg;base64,{b64_jpg}" alt="{html.escape(cam_title)}" />'
            f'</div>'
        )
    else:
        viewport_cls = "sg-cam-viewport" if is_online else "sg-cam-viewport sg-cam-viewport-offline"
        if is_mobile:
            center_title = "WEBRTC ШУУД ДҮРС ХҮЛЭЭЖ БАЙНА" if is_online else "КАМЕР САЛСАН (DISCONNECTED)"
            center_sub = (
                "Утасны WebRTC урсгалаас кадр хүлээж байна."
                if is_online
                else "Утасны камерын холболт тасарсан эсвэл зогссон байна."
            )
        else:
            center_title = "КАМЕРЫН ДҮРС (ДЕМО)" if is_online else "КАМЕР ОФЛАЙН"
            center_sub = (
                "Жишээ горимын дүрс — бодит CCTV урсгал биш"
                if is_online
                else "Камерын холболтыг шалгана уу."
            )

        viewport_html = f"""
          <div class="{viewport_cls}" style="{min_h_style}">
            <div class="sg-cam-osd-top">
              <span>{html.escape(camera['camera_id'])}</span>
              <span>{html.escape(now_display)}</span>
            </div>
            <div class="sg-cam-center-label">
              <div style="font-size:0.76rem; font-weight:700; color:#1E3A5F;">
                {center_title}
              </div>
              <div style="font-size:0.73rem; color:#697586; margin-top:3px;">
                {center_sub}
              </div>
            </div>
            <div class="sg-cam-osd-bottom">
              <span>{html.escape(device_name)}</span>
              <span>{html.escape(camera.get('resolution', '640x360'))}</span>
            </div>
          </div>
        """

    extra_mobile_meta = ""
    if is_mobile:
        analysis_status = camera.get("analysis_status") or (
            "Шинжилгээ зогссон" if is_online else "Камер холбогдоогүй"
        )
        raw_score = camera.get("anomaly_score")
        score_text = (
            f"{int(round(float(raw_score) * 100))}%"
            if raw_score is not None
            else "—"
        )
        risk_html = _risk_badge_html(camera.get("risk_level"))
        updated_at = camera.get("anomaly_updated_at") or "—"
        explanation = camera.get("explanation") or (
            "Бодит шинжилгээний үр дүн хараахан гараагүй байна («Шинжилгээ эхлүүлэх» дарна уу)."
            if is_online
            else "Камер салгагдсан тул AI шинжилгээ идэвхгүй байна."
        )
        last_conn = camera.get("last_connected_at") or now_display
        extra_mobile_meta = f"""
          <div style="padding:8px 10px; border-top:1px solid #E1E6EC; background:#F5F7FA; font-size:0.75rem; line-height:1.5;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
              <span><strong>Төхөөрөмж:</strong> {html.escape(device_name)}</span>
              {_analysis_badge_html(analysis_status)}
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
              <span><strong>Сүүлд холбогдсон:</strong> <span class="sg-mono">{html.escape(last_conn)}</span></span>
              <span><strong>Anomaly:</strong> <strong class="sg-mono" style="color:#1E3A5F;">{score_text}</strong></span>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
              <span><strong>Эрсдэл:</strong> {risk_html}</span>
              <span style="color:#697586;">Шинэчлэгдсэн: <span class="sg-mono">{html.escape(updated_at)}</span></span>
            </div>
            <div style="color:#202B38; margin-top:3px;"><strong>AI тайлбар:</strong> {html.escape(explanation)}</div>
          </div>
        """

    mobile_badge = '<span class="sg-tag sg-tag-info">WebRTC Утас</span> ' if is_mobile else ""

    st.markdown(
        f"""
        <div class="{frame_cls}">
          <div class="sg-cam-topbar">
            <span>{html.escape(cam_title)}</span>
            <span>{conn_badge}</span>
          </div>
          {viewport_html}
          <div class="sg-cam-info">
            <span style="color:#697586; font-size:0.75rem;">{mobile_badge}Төлөв:</span>
            {state_tag}
          </div>
          {extra_mobile_meta}
        </div>
        """,
        unsafe_allow_html=True,
    )

    if show_expand_button:
        if st.button(
            "Томруулах",
            key=f"{key_prefix}_expand_{camera['camera_id']}",
            use_container_width=True,
        ):
            st.session_state["selected_camera_id"] = camera["camera_id"]
            st.session_state["current_page"] = "monitoring"
            st.rerun()
