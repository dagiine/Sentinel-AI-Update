"""
Shared UI helpers, camera video clip player (CCTV / DEMO БИЧЛЭГ / Unavailable),
shared employee review component, and horizontal 16:9 historical incident cards
for SENTINEL AI.
"""

from __future__ import annotations

import html
from typing import Any, Dict, List, Optional
import streamlit as st

from services.api import post_alert_review

REVIEW_STATUS_OPTIONS = [
    "Шалгах шаардлагатай",
    "Баталгаажсан",
    "Буруу анхааруулга",
]


def render_top_header(title: str, subtitle: str) -> None:
    """Render compact enterprise page header with bottom divider."""
    st.markdown(
        f"""
        <div class="sg-top-header">
          <h1 class="sg-top-title">{html.escape(title)}</h1>
          <span class="sg-top-sub">{html.escape(subtitle)}</span>
        </div>
        """,
        unsafe_allow_html=True,
    )


def render_demo_notice() -> None:
    """Display subtle banner clarifying sample demonstration data mode."""
    if st.session_state.get("data_mode", "mock") == "mock":
        st.markdown(
            """
            <div class="sg-demo-note">
              <strong>Демо өгөгдлийн горим:</strong> Систем нь хөгжүүлэлтийн жишээ өгөгдөл дээр ажиллаж байна.
              Бодит дэлгүүрийн CCTV камер болон ML сервертэй шууд холбогдоогүй.
            </div>
            """,
            unsafe_allow_html=True,
        )


def render_ethics_notice() -> None:
    """Display neutral human-in-the-loop ethical & privacy notice."""
    st.markdown(
        """
        <div class="sg-ethics-note">
          <strong>Шийдвэр гаргалтад туслах систем:</strong> AI таамаглал нь эцсийн дүгнэлт биш.
          Царай таних, нас/хүйс/үндэс угсаа тодорхойлохгүй; анхааруулга бүрийг ажилтан биечлэн шалгаж баталгаажуулна.
        </div>
        """,
        unsafe_allow_html=True,
    )


def get_risk_tag_html(risk_level: str) -> str:
    """Return restrained enterprise tag for risk level."""
    if risk_level == "Өндөр":
        return '<span class="sg-tag sg-tag-critical">Өндөр эрсдэл</span>'
    if risk_level == "Дунд":
        return '<span class="sg-tag sg-tag-warning">Дунд эрсдэл</span>'
    return '<span class="sg-tag sg-tag-info">Бага эрсдэл</span>'


def get_status_tag_html(status: str) -> str:
    """Return restrained enterprise tag for review status."""
    if status == "Баталгаажсан":
        return f'<span class="sg-tag sg-tag-verified">{html.escape(status)}</span>'
    if status == "Шалгах шаардлагатай":
        return f'<span class="sg-tag sg-tag-warning">{html.escape(status)}</span>'
    return f'<span class="sg-tag sg-tag-neutral">{html.escape(status)}</span>'


def format_alert_display_status(status: str) -> str:
    """Format user-friendly status label for alert popups."""
    if status == "Шалгах шаардлагатай":
        return "Шалгалт хүлээгдэж байна"
    return status


def render_video_clip_player(
    alert: Dict[str, Any],
    video_clip: Optional[Dict[str, Any]],
    scrub_sec: float = 5.0,
    playing: bool = False,
    compact: bool = False,
) -> None:
    """
    Render the camera video clip section for an alert (WITHOUT pose skeleton):
      - If real CCTV URL is attached (`source_type == "cctv_clip"` and `video_url`), uses `st.video()`.
      - If no live CCTV is connected (`source_type == "demo_clip"`), renders a clearly labeled
        `DEMO БИЧЛЭГ` clip player with pre/post event seconds (-5с / +5с).
      - If missing/offline (`video_clip is None` or `source_type == "unavailable"`), shows an honest
        unavailable state and never fabricates footage or a fake live stream.
    """
    cam_label = f"{alert['camera_id']} — {alert['camera_location']}"
    if not video_clip or video_clip.get("source_type") == "unavailable":
        reason = (
            video_clip.get("clip_window")
            if video_clip and video_clip.get("clip_window")
            else "Тухайн үйл явдлын камерын бичлэгийн клип холбогдоогүй байна."
        )
        st.markdown(
            f"""
            <div class="sg-cam-frame" style="margin-bottom:6px;">
              <div class="sg-cam-topbar">
                <span>{html.escape(cam_label)}</span>
                <span>БИЧЛЭГ ОЛДСОНГҮЙ</span>
              </div>
              <div class="sg-cam-viewport sg-cam-viewport-offline" style="{'min-height:170px;' if compact else 'min-height:230px;'}">
                <div class="sg-cam-osd-top">
                  <span>{html.escape(alert['alert_id'])}</span>
                  <span>{html.escape(alert['timestamp'])}</span>
                </div>
                <div class="sg-cam-center-label">
                  <div style="font-size:0.78rem; font-weight:700; color:#23466A;">
                    БИЧЛЭГИЙН ЭХ ҮҮСВЭР БАЙХГҮЙ
                  </div>
                  <div style="font-size:0.73rem; color:#697586; margin-top:4px;">
                    {html.escape(reason)}
                  </div>
                </div>
                <div class="sg-cam-osd-bottom">
                  <span>Зохиомол дүрс үүсгэхгүй</span>
                  <span>{html.escape(alert['camera_id'])}</span>
                </div>
              </div>
            </div>
            """,
            unsafe_allow_html=True,
        )
        return

    source_type = video_clip.get("source_type", "demo_clip")
    video_url = (video_clip.get("video_url") or "").strip()
    pre_sec = int(video_clip.get("pre_seconds", 5))
    post_sec = int(video_clip.get("post_seconds", 5))
    dur_sec = float(video_clip.get("duration_seconds", 13.0)) or 13.0
    clip_window = video_clip.get("clip_window", f"-{pre_sec}с / +{post_sec}с")

    if source_type == "cctv_clip" and video_url:
        st.markdown(
            f"""
            <div style="display:flex; justify-content:space-between; align-items:center;
                        background:#23466A; color:#FFFFFF; padding:6px 10px;
                        border-radius:4px 4px 0 0; font-size:0.76rem; font-weight:600;">
              <span>{html.escape(cam_label)} • CCTV БИЧЛЭГ</span>
              <span class="sg-mono">{html.escape(clip_window)}</span>
            </div>
            """,
            unsafe_allow_html=True,
        )
        st.video(video_url)
        return

    # Explicit DEMO БИЧЛЭГ clip player (no pose skeleton, no fake live stream claim)
    pct = max(0, min(100, int(round((scrub_sec / dur_sec) * 100))))
    event_pct = max(5, min(95, int(round((float(video_clip.get("event_offset_sec", 5.0)) / dur_sec) * 100))))
    phase = (
        f"Өмнөх агшин (-{max(0.0, pre_sec - scrub_sec):.1f}с)"
        if scrub_sec < pre_sec
        else (
            "Илрүүлэлтийн мөч"
            if scrub_sec <= pre_sec + 3.0
            else f"Дараах агшин (+{scrub_sec - pre_sec - 3.0:.1f}с)"
        )
    )
    min_h = "min-height: 185px;" if compact else "min-height: 240px;"
    play_label = "▶ ТОГЛУУЛЖ БАЙНА" if playing else "⏸ ЗОГССОН"

    st.markdown(
        f"""
        <div class="sg-cam-frame" style="margin-bottom:6px;">
          <div class="sg-cam-topbar">
            <span>{html.escape(cam_label)} • <span style="background:#326DA8; padding:1px 6px; border-radius:2px;">DEMO БИЧЛЭГ</span></span>
            <span>{play_label}</span>
          </div>
          <div class="sg-cam-viewport" style="{min_h}">
            <div class="sg-cam-osd-top">
              <span>{html.escape(video_clip['clip_id'])} • {html.escape(alert['alert_id'])}</span>
              <span>{html.escape(alert['timestamp'])}</span>
            </div>
            <div class="sg-cam-center-label">
              <div style="font-size:0.78rem; font-weight:700; color:#23466A;">
                DEMO БИЧЛЭГ — КАМЕРЫН КЛИП ({html.escape(clip_window)})
              </div>
              <div style="font-size:0.74rem; color:#202B38; margin-top:4px;">
                Үе шат: <strong>{html.escape(phase)}</strong> • <span class="sg-mono">{scrub_sec:.1f}с / {dur_sec:.1f}с</span>
              </div>
              <div style="max-width:340px; margin:8px auto 0 auto;">
                <div style="position:relative; height:6px; background:#D5DEE8; border-radius:3px; overflow:hidden;">
                  <div style="width:{pct}%; height:100%; background:#326DA8;"></div>
                  <div style="position:absolute; left:{event_pct}%; top:0; bottom:0; width:3px; background:#C94C4C;"></div>
                </div>
                <div style="display:flex; justify-content:space-between; font-size:0.66rem; color:#697586; margin-top:3px;">
                  <span>-{pre_sec}с өмнө</span>
                  <span style="color:#C94C4C; font-weight:700;">Илэрсэн мөч</span>
                  <span>+{post_sec}с дараа</span>
                </div>
              </div>
            </div>
            <div class="sg-cam-osd-bottom">
              <span>Бодит CCTV холбогдоогүй үеийн DEMO клип</span>
              <span>AI үнэлгээ: {int(round(float(alert['ml_score']) * 100))}%</span>
            </div>
          </div>
        </div>
        """,
        unsafe_allow_html=True,
    )


def render_shared_review_section(
    alert: Dict[str, Any],
    mode: str,
    api_base_url: str,
    local_alerts: List[Dict[str, Any]],
    key_prefix: str,
    show_history: bool = False,
    expanded: bool = False,
    use_expander: bool = True,
) -> None:
    """
    Shared employee review workflow backed by the exact same alert state & post_alert_review API.
    Used identically inside Homepage Popup, Homepage Alert Panel, and Incident Details.
    """
    alert_id = alert["alert_id"]
    curr_status = alert.get("review_status", "Шалгах шаардлагатай")
    curr_notes = alert.get("employee_notes", "")
    reviewed_at = alert.get("reviewed_at", "")
    history = alert.get("review_history", [])

    def _render_body() -> None:
        if reviewed_at:
            st.markdown(
                f"<div style='font-size:0.74rem; color:#398263; margin-bottom:4px;'>"
                f"<strong>Сүүлд шалгасан цаг:</strong> <span class='sg-mono'>{html.escape(reviewed_at)}</span> • Төлөв: <strong>{html.escape(curr_status)}</strong>"
                f"</div>",
                unsafe_allow_html=True,
            )
        if curr_notes:
            st.markdown(
                f"<div style='font-size:0.74rem; color:#202B38; background:#F5F7FA; border:1px solid #E1E6EC; border-radius:3px; padding:5px 8px; margin-bottom:6px;'>"
                f"<strong>Өмнөх тэмдэглэл:</strong> {html.escape(curr_notes)}"
                f"</div>",
                unsafe_allow_html=True,
            )

        curr_idx = (
            REVIEW_STATUS_OPTIONS.index(curr_status)
            if curr_status in REVIEW_STATUS_OPTIONS
            else 0
        )
        chosen_status = st.selectbox(
            "Шалгалтын төлөв",
            options=REVIEW_STATUS_OPTIONS,
            index=curr_idx,
            key=f"{key_prefix}_status_{alert_id}",
        )
        notes_val = st.text_area(
            "Ажилтны тэмдэглэл",
            value=curr_notes,
            placeholder="Шалгалтын үр дүн болон нэмэлт тайлбарыг бичнэ үү...",
            height=80,
            key=f"{key_prefix}_notes_{alert_id}",
        )

        if st.button(
            "Тэмдэглэл хадгалах",
            key=f"{key_prefix}_save_{alert_id}",
            type="primary",
            use_container_width=True,
        ):
            with st.spinner("Шалгалтын мэдээллийг хадгалж байна..."):
                ok, msg = post_alert_review(
                    alert_id=alert_id,
                    review_status=chosen_status,
                    employee_notes=notes_val.strip(),
                    mode=mode,
                    api_base_url=api_base_url,
                    local_alerts=local_alerts,
                )
            if ok:
                st.session_state["last_review_feedback"] = {"alert_id": alert_id, "ok": True, "msg": msg}
                st.rerun()
            else:
                st.error(msg)

        feedback = st.session_state.get("last_review_feedback")
        if feedback and feedback.get("alert_id") == alert_id and feedback.get("ok"):
            st.success(feedback["msg"])

        if show_history:
            st.markdown(
                "<div style='font-size:0.76rem; font-weight:700; color:#23466A; margin-top:8px; margin-bottom:5px;'>Шалгалтын түүх</div>",
                unsafe_allow_html=True,
            )
            if not history:
                st.markdown(
                    "<div style='font-size:0.73rem; color:#697586;'>Одоогоор шалгалтын түүх бүртгэгдээгүй байна.</div>",
                    unsafe_allow_html=True,
                )
            else:
                for entry in history:
                    note_txt = html.escape(entry.get("notes") or "Тэмдэглэл оруулаагүй")
                    st.markdown(
                        f"""
                        <div class="sg-history-item">
                          <div style="display:flex; justify-content:space-between; gap:6px; margin-bottom:2px;">
                            <span class="sg-mono" style="font-weight:700; color:#23466A;">{html.escape(entry.get('reviewed_at', ''))}</span>
                            {get_status_tag_html(entry.get('status', 'Шалгах шаардлагатай'))}
                          </div>
                          <div style="color:#697586; font-size:0.71rem;">Шалгасан: {html.escape(entry.get('reviewed_by', 'Ээлжийн менежер'))}</div>
                          <div style="color:#202B38; margin-top:2px;">{note_txt}</div>
                        </div>
                        """,
                        unsafe_allow_html=True,
                    )

    if use_expander:
        with st.expander("Ажилтны шалгалт ба тэмдэглэл", expanded=expanded):
            _render_body()
    else:
        st.markdown(
            "<div style='font-size:0.82rem; font-weight:700; color:#23466A; margin:6px 0;'>Ажилтны шалгалт ба тэмдэглэл</div>",
            unsafe_allow_html=True,
        )
        _render_body()


def render_historical_incident_card(
    alert: Dict[str, Any],
    video_clips: Optional[Dict[str, Dict[str, Any]]] = None,
    key_prefix: str = "hist",
) -> None:
    """Render compact horizontal 16:9 thumbnail card for 'Өмнөх сэжигтэй үйл явдлууд'."""
    score_pct = int(round(float(alert["ml_score"]) * 100))
    clip = (video_clips or {}).get(alert.get("video_clip_id", ""))
    src = clip.get("source_type") if clip else "unavailable"
    thumb_label = (
        "CCTV БИЧЛЭГ"
        if src == "cctv_clip"
        else ("DEMO БИЧЛЭГ" if src == "demo_clip" else "БИЧЛЭГГҮЙ")
    )
    cam_label = alert.get("camera_name") or f"{alert['camera_id']} — {alert['camera_location']}"
    saved_note = (alert.get("employee_notes") or "").strip()
    note_html = (
        f'<div style="font-size:0.72rem; color:#202B38; background:#F5F7FA; border:1px solid #E1E6EC; border-radius:4px; padding:4px 6px; margin-top:5px;">'
        f'<strong>Тэмдэглэл:</strong> {html.escape(saved_note[:68])}{"..." if len(saved_note) > 68 else ""}'
        f'</div>'
        if saved_note
        else ""
    )

    st.markdown(
        f"""
        <div class="sg-hist-box">
          <div class="sg-hist-thumb">
            <div style="font-size:0.69rem; font-weight:700; color:#1E3A5F;">
              {thumb_label}
            </div>
            <div style="font-size:0.75rem; font-weight:600; color:#2563EB; margin-top:3px;">
              {html.escape(cam_label)}
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; margin-bottom:3px;">
            <span class="sg-mono" style="font-size:0.8rem; font-weight:700; color:#202B38;">{html.escape(alert['alert_id'])}</span>
            <span class="sg-mono" style="font-size:0.75rem; font-weight:600; color:#1E3A5F;">AI: {score_pct}%</span>
          </div>

          <div style="font-size:0.73rem; color:#697586; margin-bottom:5px;">
            <span class="sg-mono">{html.escape(alert['timestamp'])}</span>
          </div>

          <div>{get_status_tag_html(alert['review_status'])}</div>
          {note_html}
        </div>
        """,
        unsafe_allow_html=True,
    )

    if st.button(
        "Бичлэг үзэх",
        key=f"{key_prefix}_btn_{alert['alert_id']}",
        use_container_width=True,
    ):
        st.session_state["selected_alert_id"] = alert["alert_id"]
        st.session_state["selected_camera_id"] = alert["camera_id"]
        st.session_state["current_page"] = "incident_details"
        st.rerun()
