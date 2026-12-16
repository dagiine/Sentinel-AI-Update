"""
Dedicated Camera Monitoring page (2. Камерын хяналт) for SENTINEL AI.
Displays all 4 cameras in a 2x2 grid, expanded large preview of selected camera
(including WebRTC smartphone cameras CAM-05+), Start/Stop AI Analysis controls,
authoritative Anomaly Score, detection history, and sample generator.
"""

from __future__ import annotations

from datetime import datetime
import streamlit as st

from components.camera_view import render_camera_view
from components.incident_card import (
    get_risk_tag_html,
    render_demo_notice,
    render_top_header,
)
from services.api import get_alerts, get_cameras
from services.mobile_camera import (
    STATUS_CONNECTED,
    disconnect_mobile_camera,
    fetch_mobile_frame,
    get_mobile_cameras,
    start_camera_analysis,
    stop_camera_analysis,
)
from services.mock_data import create_simulated_alert


def render() -> None:
    """Render the dedicated camera management interface."""
    render_top_header(
        "Камерын хяналт",
        "SENTINEL AI • 4 камерын 2×2 сүлжээ, WebRTC утасны камер ба AI шинжилгээ",
    )
    render_demo_notice()

    mode = st.session_state.get("data_mode", "mock")
    api_base_url = st.session_state.get("api_base_url", "https://localhost:8000")
    verify_ssl = bool(st.session_state.get("verify_ssl", False))
    streaming_enabled = bool(st.session_state.get("streaming_backend_enabled", False))
    local_cameras = st.session_state.get("cameras", [])
    local_alerts = st.session_state.get("alerts", [])
    local_video_clips = st.session_state.get("video_clips", {})

    with st.spinner("Камерын мэдээллийг ачаалж байна..."):
        cameras, cam_err = get_cameras(mode, api_base_url, local_cameras)
        alerts, alert_err = get_alerts(mode, api_base_url, local_alerts)

    if cam_err or alert_err:
        st.error(cam_err or alert_err)
        return

    cameras = cameras or []
    alerts = alerts or []
    mobile_cameras = []
    if mode == "api" or streaming_enabled:
        mobile_cameras, _ = get_mobile_cameras(api_base_url, verify_ssl=verify_ssl)
    else:
        mobile_cameras = [c for c in cameras if c.get("is_mobile")]

    main_cameras = [c for c in cameras if not c.get("is_mobile")]
    all_cameras = list(main_cameras) + list(mobile_cameras)
    if not all_cameras:
        st.info("Камерын мэдээлэл олдсонгүй.")
        return

    pending_cam_ids = {
        a["camera_id"]
        for a in alerts
        if a.get("review_status") == "Шалгах шаардлагатай"
    }

    cam_ids = [c["camera_id"] for c in all_cameras]
    selected_cam_id = st.session_state.get("selected_camera_id", cam_ids[0])
    if selected_cam_id not in cam_ids:
        selected_cam_id = cam_ids[0]

    sel_col, sim_col = st.columns([2.2, 1])
    with sel_col:
        chosen_id = st.selectbox(
            "Томруулж харах камер сонгох",
            options=cam_ids,
            index=cam_ids.index(selected_cam_id),
            format_func=lambda cid: next(
                (f"{c['name']} ({c['status']})" for c in all_cameras if c["camera_id"] == cid),
                cid,
            ),
        )
        st.session_state["selected_camera_id"] = chosen_id

    cam = next(c for c in all_cameras if c["camera_id"] == chosen_id)

    with sim_col:
        st.markdown("<div style='height: 26px;'></div>", unsafe_allow_html=True)
        if st.button("Жишээ илрүүлэлт үүсгэх", type="primary", use_container_width=True):
            new_alert, new_clip = create_simulated_alert(
                camera_id=cam["camera_id"],
                camera_location=cam["location"],
                existing_count=len(alerts),
                camera_status=cam["status"],
                camera_name=cam.get("name"),
            )
            local_alerts.insert(0, new_alert)
            local_video_clips[new_clip["clip_id"]] = new_clip
            st.session_state["alerts"] = local_alerts
            st.session_state["video_clips"] = local_video_clips
            st.session_state["selected_alert_id"] = new_alert["alert_id"]
            st.session_state["active_popup_alert_id"] = new_alert["alert_id"]

            seen_ids = set(st.session_state.get("seen_popup_alert_ids", []))
            seen_ids.add(new_alert["alert_id"])
            st.session_state["seen_popup_alert_ids"] = list(seen_ids)

            if "timeline" not in cam or not isinstance(cam["timeline"], list):
                cam["timeline"] = []
            cam["timeline"].insert(
                0,
                {
                    "time": datetime.now().strftime("%H:%M:%S"),
                    "event": f"[Жишээ] {new_alert['movement_summary']} ({new_alert['alert_id']})",
                    "score": new_alert["ml_score"],
                    "risk": new_alert["risk_level"],
                },
            )
            cam["motion_status"] = "Анхааруулгатай"
            cam["last_frame_time"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            st.rerun()

    # Top: Expanded Video Preview + Camera Status & Detection History
    left_large, right_history = st.columns([1.8, 1], gap="medium")

    selected_frame_bytes = None
    if cam.get("is_mobile") and cam.get("connection_status") == STATUS_CONNECTED:
        selected_frame_bytes = fetch_mobile_frame(api_base_url, cam["camera_id"], verify_ssl=verify_ssl)

    with left_large:
        render_camera_view(
            cam,
            is_selected=True,
            has_active_alert=(cam["camera_id"] in pending_cam_ids),
            large=True,
            show_expand_button=False,
            live_frame_bytes=selected_frame_bytes,
            key_prefix="mon_large",
        )
        if cam.get("is_mobile"):
            is_live = cam.get("connection_status") == STATUS_CONNECTED and cam.get("status") == "Онлайн"
            is_running = bool(cam.get("analysis_running", False))
            c1, c2, c3 = st.columns(3, gap="small")
            with c1:
                if st.button(
                    "Шинжилгээ эхлүүлэх",
                    key="mon_start_ai_btn",
                    type="primary",
                    use_container_width=True,
                    disabled=(not is_live or is_running),
                ):
                    ok, msg, _ = start_camera_analysis(api_base_url, cam["camera_id"], verify_ssl=verify_ssl)
                    st.toast(msg)
                    st.rerun()
            with c2:
                if st.button(
                    "Шинжилгээ зогсоох",
                    key="mon_stop_ai_btn",
                    use_container_width=True,
                    disabled=(not is_live or not is_running),
                ):
                    ok, msg, _ = stop_camera_analysis(api_base_url, cam["camera_id"], verify_ssl=verify_ssl)
                    st.toast(msg)
                    st.rerun()
            with c3:
                if st.button(
                    "Камер салгах",
                    key="mon_disc_btn",
                    use_container_width=True,
                    disabled=(cam.get("connection_status") == "Салсан"),
                ):
                    ok, msg = disconnect_mobile_camera(api_base_url, cam["camera_id"], verify_ssl=verify_ssl)
                    st.toast(msg)
                    st.rerun()

        st.markdown(
            f"""
            <div class="sg-panel">
              <div class="sg-panel-header">Камерын техникийн мэдээлэл</div>
              <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:10px; font-size:0.8rem;">
                <div><span style="color:#697586;">Байршил / Төхөөрөмж</span><br/><strong>{cam.get('device_name') or cam['location']}</strong></div>
                <div><span style="color:#697586;">Холболтын төлөв</span><br/><strong>{cam.get('connection_status') or cam['status']}</strong></div>
                <div><span style="color:#697586;">Сүүлийн кадр</span><br/><strong class="sg-mono">{cam['last_frame_time']}</strong></div>
              </div>
            </div>
            """,
            unsafe_allow_html=True,
        )

    with right_history:
        st.markdown(
            f"""
            <div class="sg-panel" style="margin-bottom:8px;">
              <div class="sg-panel-header" style="margin-bottom:4px;">
                <span>{cam['camera_id']} — Илрүүлэлтийн түүх</span>
              </div>
              <div style="font-size:0.76rem; color:#697586;">
                Сонгосон камер дээр бүртгэгдсэн сүүлийн хөдөлгөөний тэмдэглэл
              </div>
            </div>
            """,
            unsafe_allow_html=True,
        )

        timeline = cam.get("timeline", [])
        if not timeline:
            st.info("Энэ камер дээр одоогоор илрүүлэлтийн түүх алга байна.")
        else:
            for item in timeline:
                pct = int(round(float(item["score"]) * 100))
                st.markdown(
                    f"""
                    <div class="sg-alert-row">
                      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                        <span class="sg-mono" style="font-size:0.78rem; font-weight:700; color:#23466A;">{item['time']}</span>
                        <div>
                          <span class="sg-mono" style="font-size:0.74rem; margin-right:5px;">{pct}%</span>
                          {get_risk_tag_html(item['risk'])}
                        </div>
                      </div>
                      <div style="font-size:0.8rem; color:#202B38;">{item['event']}</div>
                    </div>
                    """,
                    unsafe_allow_html=True,
                )

    # Bottom: 2x2 Camera Grid of all 4 main cameras
    st.markdown(
        """
        <div style="margin-top:14px; padding-top:10px; border-top:1px solid #E1E6EC; margin-bottom:10px;">
          <span style="font-size:0.94rem; font-weight:700; color:#23466A;">Бүх камерууд (2×2 сүлжээ)</span>
        </div>
        """,
        unsafe_allow_html=True,
    )

    grid_cams = main_cameras[:4]
    for row_start in range(0, len(grid_cams), 2):
        cols = st.columns(2, gap="small")
        for idx, col in enumerate(cols):
            c_idx = row_start + idx
            if c_idx < len(grid_cams):
                item_cam = grid_cams[c_idx]
                with col:
                    render_camera_view(
                        item_cam,
                        is_selected=(item_cam["camera_id"] == cam["camera_id"]),
                        has_active_alert=(item_cam["camera_id"] in pending_cam_ids),
                        large=False,
                        show_expand_button=False,
                        key_prefix="mon_grid",
                    )
                    if st.button(
                        f"{item_cam['camera_id']} сонгох",
                        key=f"mon_select_{item_cam['camera_id']}",
                        use_container_width=True,
                    ):
                        st.session_state["selected_camera_id"] = item_cam["camera_id"]
                        st.rerun()

    if mobile_cameras:
        st.markdown(
            """
            <div style="margin-top:14px; padding-top:10px; border-top:1px solid #E1E6EC; margin-bottom:10px;">
              <span style="font-size:0.94rem; font-weight:700; color:#23466A;">Утаснаас холбосон камерууд</span>
            </div>
            """,
            unsafe_allow_html=True,
        )
        for m_start in range(0, len(mobile_cameras), 2):
            m_cols = st.columns(2, gap="small")
            for idx, col in enumerate(m_cols):
                m_idx = m_start + idx
                if m_idx < len(mobile_cameras):
                    mcam = mobile_cameras[m_idx]
                    m_frame = (
                        fetch_mobile_frame(api_base_url, mcam["camera_id"], verify_ssl=verify_ssl)
                        if mcam.get("connection_status") == STATUS_CONNECTED
                        else None
                    )
                    with col:
                        render_camera_view(
                            mcam,
                            is_selected=(mcam["camera_id"] == cam["camera_id"]),
                            has_active_alert=(mcam["camera_id"] in pending_cam_ids),
                            large=False,
                            show_expand_button=False,
                            live_frame_bytes=m_frame,
                            key_prefix="mon_mob",
                        )
                        if st.button(
                            f"{mcam['camera_id']} сонгох",
                            key=f"mon_mob_select_{mcam['camera_id']}",
                            use_container_width=True,
                        ):
                            st.session_state["selected_camera_id"] = mcam["camera_id"]
                            st.rerun()
