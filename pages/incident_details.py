"""
Incident History & Video Review page (Үйл явдлын түүх) for SENTINEL AI.
Layout:
  LEFT/MAIN: Camera Video Clip viewer (CCTV / DEMO БИЧЛЭГ / unavailable) with
             pre/post event timeline (-5с..+5с), and directly BELOW the video clip,
             the employee review panel ("Ажилтны шалгалт ба тэмдэглэл").
  RIGHT:     Event metadata, AI score, computed movement features, and explanation.
  BOTTOM:    Thumbnail cards of past events ("Өмнөх сэжигтэй үйл явдлууд").
"""

from __future__ import annotations

import html
import streamlit as st

from components.incident_card import (
    get_risk_tag_html,
    get_status_tag_html,
    render_demo_notice,
    render_historical_incident_card,
    render_shared_review_section,
    render_top_header,
    render_video_clip_player,
)
from services.api import get_alert_details, get_alerts, get_video_clip
from services.mock_data import ALERT_DISCLAIMER


def render() -> None:
    """Render the video review & historical incident list page."""
    render_top_header(
        "Үйл явдлын түүх ба бичлэг шалгалт",
        "Сонгосон анхааруулгын камерын бичлэг болон ажилтны шалгалт",
    )
    render_demo_notice()

    mode = st.session_state.get("data_mode", "mock")
    api_base_url = st.session_state.get("api_base_url", "http://localhost:8000")
    local_alerts = st.session_state.get("alerts", [])
    local_video_clips = st.session_state.get("video_clips", {})

    with st.spinner("Үйл явдлын мэдээллийг ачаалж байна..."):
        alerts, err = get_alerts(mode, api_base_url, local_alerts)

    if err:
        st.error(err)
        return
    alerts = alerts or []
    if not alerts:
        st.info("Шалгах үйл явдал одоогоор алга байна.")
        return

    sorted_alerts = sorted(alerts, key=lambda x: x["timestamp"], reverse=True)
    alert_ids = [a["alert_id"] for a in sorted_alerts]
    default_id = st.session_state.get("selected_alert_id")
    if default_id not in alert_ids:
        default_id = alert_ids[0]

    nav_prev, nav_sel, nav_next = st.columns([1, 2.6, 1])
    curr_pos = alert_ids.index(default_id)

    with nav_prev:
        st.markdown("<div style='height: 26px;'></div>", unsafe_allow_html=True)
        if st.button("← Өмнөх", disabled=(curr_pos == 0), use_container_width=True):
            st.session_state["selected_alert_id"] = alert_ids[curr_pos - 1]
            st.rerun()

    with nav_sel:
        selected_id = st.selectbox(
            "Үйл явдал сонгох",
            options=alert_ids,
            index=curr_pos,
            format_func=lambda aid: next(
                (
                    f"{a['alert_id']} — {a['timestamp']} • {a.get('camera_name') or a['camera_id']} ({a['review_status']})"
                    for a in sorted_alerts
                    if a["alert_id"] == aid
                ),
                aid,
            ),
        )
        st.session_state["selected_alert_id"] = selected_id

    with nav_next:
        st.markdown("<div style='height: 26px;'></div>", unsafe_allow_html=True)
        if st.button("Дараах →", disabled=(curr_pos >= len(alert_ids) - 1), use_container_width=True):
            st.session_state["selected_alert_id"] = alert_ids[curr_pos + 1]
            st.rerun()

    alert, detail_err = get_alert_details(selected_id, mode, api_base_url, local_alerts)
    if detail_err or not alert:
        st.error(detail_err or "Мэдээлэл олдсонгүй.")
        return

    video_clip = get_video_clip(alert, mode, api_base_url, local_video_clips)
    score_pct = int(round(float(alert["ml_score"]) * 100))
    features = alert.get("movement_features", {})
    cam_label = alert.get("camera_name") or f"{alert['camera_id']} — {alert['camera_location']}"

    # Main 2-column layout: Video + Below-Video Review | Right Metadata
    left_col, right_col = st.columns([1.35, 1], gap="medium")

    with left_col:
        play_state = bool(st.session_state.get("evidence_playing", False))
        dur_sec = float((video_clip or {}).get("duration_seconds") or 13.0)
        scrub_sec = min(float(st.session_state.get("evidence_scrub", 5.0)), dur_sec)

        render_video_clip_player(
            alert=alert,
            video_clip=video_clip,
            scrub_sec=scrub_sec,
            playing=play_state,
            compact=False,
        )

        if video_clip and video_clip.get("source_type") == "demo_clip":
            pb1, pb2, pb3 = st.columns([1, 1, 2.2])
            with pb1:
                if st.button("▶ Тоглуулах" if not play_state else "⏸ Зогсоох", use_container_width=True):
                    st.session_state["evidence_playing"] = not play_state
                    st.rerun()
            with pb2:
                if st.button("⏮ Эхлэл (-5с)", use_container_width=True):
                    st.session_state["evidence_playing"] = False
                    st.session_state["evidence_scrub"] = 0.0
                    st.rerun()
            with pb3:
                new_scrub = st.slider(
                    "Клипийн цаг (-5с .. +5с)",
                    min_value=0.0,
                    max_value=dur_sec,
                    value=scrub_sec,
                    step=0.5,
                    label_visibility="collapsed",
                )
                st.session_state["evidence_scrub"] = new_scrub

        # Employee Review directly BELOW the video clip player
        st.markdown("<div style='height: 6px;'></div>", unsafe_allow_html=True)
        with st.container(border=True):
            render_shared_review_section(
                alert=alert,
                mode=mode,
                api_base_url=api_base_url,
                local_alerts=local_alerts,
                key_prefix="detail_rev",
                show_history=True,
                expanded=True,
                use_expander=False,
            )

    with right_col:
        pre_s = int((video_clip or {}).get("pre_seconds", 5))
        post_s = int((video_clip or {}).get("post_seconds", 5))
        st.markdown(
            f"""
            <div class="sg-panel">
              <div class="sg-panel-header">
                <span>Үйл явдлын мэдээлэл</span>
                <div>{get_risk_tag_html(alert['risk_level'])} {get_status_tag_html(alert['review_status'])}</div>
              </div>
              <div style="display:grid; grid-template-columns: 1fr 1fr; gap:8px; font-size:0.8rem; margin-bottom:10px;">
                <div><span style="color:#697586;">Анхааруулгын ID:</span><br/><strong class="sg-mono">{html.escape(alert['alert_id'])}</strong></div>
                <div><span style="color:#697586;">Камер:</span><br/><strong>{html.escape(cam_label)}</strong></div>
                <div><span style="color:#697586;">Илэрсэн цаг:</span><br/><strong class="sg-mono">{html.escape(alert['timestamp'])}</strong></div>
                <div><span style="color:#697586;">AI үнэлгээ:</span><br/><strong class="sg-mono" style="color:#1E3A5F;">{score_pct}%</strong></div>
              </div>
              <div style="border-top:1px solid #E1E6EC; padding-top:8px; font-size:0.8rem; line-height:1.55;">
                <div><strong>Товч тайлбар:</strong> {html.escape(alert['movement_summary'])}</div>
                <div><strong>Биеийн чиглэлийн өөрчлөлт:</strong> {html.escape(features.get('body_orientation_changes', '—'))}</div>
                <div><strong>Гарын байрлалын өөрчлөлт:</strong> {html.escape(features.get('hand_position_changes', '—'))}</div>
                <div><strong>Хугацаа:</strong> {html.escape(features.get('movement_duration', '3.0 секунд'))}</div>
              </div>
              <div class="sg-disclaimer" style="margin-top:8px;">{html.escape(ALERT_DISCLAIMER)}</div>
            </div>
            """,
            unsafe_allow_html=True,
        )

        st.markdown(
            f"""
            <div class="sg-panel">
              <div class="sg-panel-header">AI тайлбар ба бичлэгийн цагийн дараалал</div>
              <div style="font-size:0.81rem; color:#202B38; line-height:1.55; margin-bottom:8px;">
                {html.escape(alert['genai_explanation'])}
              </div>
              <div style="border-top:1px solid #E1E6EC; padding-top:8px; font-size:0.78rem; color:#202B38; line-height:1.55;">
                <div><span class="sg-mono" style="color:#2563EB; font-weight:600;">-{pre_s}.0с – 0.0с:</span> Үйл явдлын өмнөх хэсэг</div>
                <div><span class="sg-mono" style="color:#C94C4C; font-weight:600;">0.0с – 3.0с:</span> Хөдөлгөөний хэв маяг илэрсэн хэсэг</div>
                <div><span class="sg-mono" style="color:#2563EB; font-weight:600;">3.0с – +{post_s}.0с:</span> Үйл явдлын дараах хэсэг</div>
              </div>
            </div>
            """,
            unsafe_allow_html=True,
        )

    # Bottom Thumbnail List of Events
    st.markdown(
        """
        <div style="margin-top:14px; padding-top:10px; border-top:1px solid #E1E6EC; margin-bottom:10px;
                    display:flex; justify-content:space-between; align-items:baseline;">
          <span style="font-size:0.95rem; font-weight:700; color:#1E3A5F;">Өмнөх сэжигтэй үйл явдлууд</span>
          <span style="font-size:0.76rem; color:#697586;">Аль ч тохиолдлыг дарж бичлэг рүү шилжинэ</span>
        </div>
        """,
        unsafe_allow_html=True,
    )

    for row_start in range(0, min(len(sorted_alerts), 6), 3):
        cols = st.columns(3, gap="small")
        for idx, col in enumerate(cols):
            item_idx = row_start + idx
            if item_idx < min(len(sorted_alerts), 6):
                with col:
                    render_historical_incident_card(
                        sorted_alerts[item_idx],
                        video_clips=local_video_clips,
                        key_prefix="hist_list",
                    )
