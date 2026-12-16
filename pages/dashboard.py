"""
Homepage (Нүүр хуудас) for SENTINEL AI.
Simple, employee-friendly layout:
  - Header: 'Камерын хяналт' + '+ Утасны камер холбох' button on the right
  - 2x2 Camera Grid (CAM-01 — Үүд .. CAM-04 — Агуулах) unchanged in size
  - Separate section 'Утаснаас холбосон камерууд' for WebRTC cameras CAM-05, CAM-06, ...
    with Start/Stop Analysis, live Anomaly Score, Live 16:9 Preview, and Disconnect
  - Right-side clean Alert Panel + WebSocket /ws/alerts live alert listener
  - Light-gray blurred modal alert popup (closes via Escape, ×, or 'Хаах')
"""

from __future__ import annotations

from datetime import datetime
import html
from typing import Any, Dict, List, Optional
import streamlit as st
import streamlit.components.v1 as components

from components.alert_panel import render_alert_panel
from components.camera_view import render_camera_view
from components.incident_card import (
    get_risk_tag_html,
    render_demo_notice,
    render_historical_incident_card,
    render_video_clip_player,
)
from components.phone_connect_dialog import render_phone_connect_dialog
from services.api import get_alerts, get_cameras
from services.mobile_camera import (
    STATUS_CONNECTED,
    disconnect_mobile_camera,
    fetch_mobile_frame,
    get_mobile_cameras,
    set_camera_stream_profile,
    start_camera_analysis,
    stop_camera_analysis,
)
from services.mock_data import ALERT_DISCLAIMER, create_simulated_alert


def _mount_ws_alerts_listener(api_base_url: str) -> None:
    """Mount a zero-height WebSocket /ws/alerts listener that nudges Streamlit when a new alert arrives."""
    clean = (api_base_url or "https://localhost:8000").strip().rstrip("/")
    if clean.startswith("https://"):
        ws_url = "wss://" + clean[len("https://") :] + "/ws/alerts"
    elif clean.startswith("http://"):
        ws_url = "ws://" + clean[len("http://") :] + "/ws/alerts"
    else:
        return

    components.html(
        f"""
        <script>
          (function () {{
            if (window.__sentinelAlertWsInit) return;
            window.__sentinelAlertWsInit = true;
            try {{
              const ws = new WebSocket({ws_url!r});
              ws.onmessage = function (ev) {{
                try {{
                  const msg = JSON.parse(ev.data);
                  if (msg && msg.type === "new_alert") {{
                    window.parent.postMessage({{ type: "sentinel_new_alert" }}, "*");
                  }}
                }} catch (_) {{}}
              }};
            }} catch (_) {{}}
          }})();
        </script>
        """,
        height=0,
    )


@st.dialog("ШИНЭ АНХААРУУЛГА", width="medium")
def _show_alert_popup(alert: Dict[str, Any], video_clip: Optional[Dict[str, Any]]) -> None:
    """
    Centered modal alert popup with subtle light-gray blurred homepage backdrop.
    Contains camera video preview, key alert fields, primary review button, and close button.
    """
    score_pct = int(round(float(alert["ml_score"]) * 100))
    cam_label = alert.get("camera_name") or f"{alert['camera_id']} — {alert['camera_location']}"

    st.markdown(
        f"""
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <span class="sg-mono" style="font-size:0.88rem; font-weight:700; color:#1E3A5F;">
            {html.escape(alert['alert_id'])}
          </span>
          {get_risk_tag_html(alert['risk_level'])}
        </div>
        <div class="sg-panel" style="padding:9px 11px; margin-bottom:8px;">
          <div style="font-size:0.8rem; color:#202B38; line-height:1.5;">
            <div><strong>Камер:</strong> {html.escape(cam_label)}</div>
            <div>
              <strong>Илэрсэн цаг:</strong> <span class="sg-mono">{html.escape(alert['timestamp'])}</span>
              &nbsp;•&nbsp;
              <strong>AI үнэлгээ:</strong> <strong style="color:#C94C4C;">{score_pct}%</strong>
            </div>
            <div style="margin-top:4px;"><strong>Тайлбар:</strong> {html.escape(alert['movement_summary'])}</div>
          </div>
        </div>
        """,
        unsafe_allow_html=True,
    )

    render_video_clip_player(
        alert=alert,
        video_clip=video_clip,
        compact=True,
    )

    st.markdown(
        f'<div class="sg-disclaimer" style="margin-bottom:10px;">{html.escape(ALERT_DISCLAIMER)}</div>',
        unsafe_allow_html=True,
    )

    b_open, b_close = st.columns([2.2, 1], gap="small")
    with b_open:
        if st.button(
            "Бичлэг үзэж шалгах",
            key=f"modal_popup_open_{alert['alert_id']}",
            type="primary",
            use_container_width=True,
        ):
            st.session_state["selected_alert_id"] = alert["alert_id"]
            st.session_state["selected_camera_id"] = alert["camera_id"]
            st.session_state["active_popup_alert_id"] = None
            st.session_state["current_page"] = "incident_details"
            st.rerun()
    with b_close:
        if st.button(
            "Хаах",
            key=f"modal_popup_close_{alert['alert_id']}",
            use_container_width=True,
        ):
            st.session_state["active_popup_alert_id"] = None
            st.rerun()


def _render_connected_mobile_cameras_section(
    mobile_cameras: List[Dict[str, Any]],
    chosen_cam_id: str,
    pending_cam_ids: set,
    api_base_url: str,
    verify_ssl: bool,
) -> None:
    """Render the dedicated 'Утаснаас холбосон камерууд' section below the 2x2 grid."""
    st.markdown(
        """
        <div style="margin-top:14px; padding-top:10px; border-top:1px solid #E1E6EC; margin-bottom:8px;
                    display:flex; justify-content:space-between; align-items:baseline;">
          <span style="font-size:0.94rem; font-weight:700; color:#1E3A5F;">Утаснаас холбосон камерууд</span>
          <span style="font-size:0.74rem; color:#697586;">WebRTC шууд урсгал ба AI шинжилгээний удирдлага</span>
        </div>
        """,
        unsafe_allow_html=True,
    )

    if not mobile_cameras:
        st.info("Одоогоор утаснаас холбосон камер алга. Дээрх «+ Утасны камер холбох» товчийг дарж холбоно уу.")
        return

    for m_start in range(0, len(mobile_cameras), 2):
        m_cols = st.columns(2, gap="small")
        for m_idx, m_col in enumerate(m_cols):
            pos = m_start + m_idx
            if pos >= len(mobile_cameras):
                continue
            mcam = mobile_cameras[pos]
            cid = mcam["camera_id"]
            is_live = mcam.get("connection_status") == STATUS_CONNECTED and mcam.get("status") == "Онлайн"
            is_running = bool(mcam.get("analysis_running", False))
            frame_bytes = fetch_mobile_frame(api_base_url, cid, verify_ssl=verify_ssl) if is_live else None

            with m_col:
                render_camera_view(
                    mcam,
                    is_selected=(cid == chosen_cam_id),
                    has_active_alert=(cid in pending_cam_ids),
                    large=False,
                    show_expand_button=True,
                    live_frame_bytes=frame_bytes,
                    key_prefix="home_mob",
                )

                b_start, b_stop, b_disc = st.columns(3, gap="small")
                with b_start:
                    if st.button(
                        "Шинжилгээ эхлүүлэх",
                        key=f"mob_start_ai_{cid}",
                        type="primary",
                        use_container_width=True,
                        disabled=(not is_live or is_running),
                    ):
                        ok, msg, _ = start_camera_analysis(api_base_url, cid, verify_ssl=verify_ssl)
                        st.session_state["mob_action_feedback"] = (ok, msg)
                        st.rerun()

                with b_stop:
                    if st.button(
                        "Шинжилгээ зогсоох",
                        key=f"mob_stop_ai_{cid}",
                        use_container_width=True,
                        disabled=(not is_live or not is_running),
                    ):
                        ok, msg, _ = stop_camera_analysis(api_base_url, cid, verify_ssl=verify_ssl)
                        st.session_state["mob_action_feedback"] = (ok, msg)
                        st.rerun()

                with b_disc:
                    if st.button(
                        "Камер салгах",
                        key=f"mob_disc_{cid}",
                        use_container_width=True,
                        disabled=(mcam.get("connection_status") == "Салсан"),
                    ):
                        ok, msg = disconnect_mobile_camera(api_base_url, cid, verify_ssl=verify_ssl)
                        st.session_state["mob_action_feedback"] = (ok, msg)
                        st.rerun()

                with st.expander(f"{cid} чанар / FPS тохируулах", expanded=False):
                    fps_val = st.slider("FPS", min_value=1, max_value=15, value=int(mcam.get("fps") or 5), key=f"fps_{cid}")
                    res_opt = st.selectbox(
                        "Нягтрал",
                        options=["640x360", "960x540", "1280x720"],
                        index=0,
                        key=f"res_{cid}",
                    )
                    if st.button("Хадгалах", key=f"save_prof_{cid}", use_container_width=True):
                        w, h = (int(x) for x in res_opt.split("x"))
                        ok, msg = set_camera_stream_profile(api_base_url, cid, fps_val, w, h, verify_ssl=verify_ssl)
                        st.session_state["mob_action_feedback"] = (ok, msg)
                        st.rerun()


def render() -> None:
    """Render the simple, employee-friendly homepage."""
    h_left, h_right = st.columns([3.0, 1.35], gap="small")
    with h_left:
        st.markdown(
            """
            <div style="padding-bottom:6px;">
              <h1 class="sg-top-title">Камерын хяналт</h1>
              <span class="sg-top-sub">Салбарын камерын одоогийн төлөв</span>
            </div>
            """,
            unsafe_allow_html=True,
        )
    with h_right:
        st.markdown("<div style='height: 4px;'></div>", unsafe_allow_html=True)
        if st.button(
            "+ Утасны камер холбох",
            key="home_open_phone_dialog_btn",
            type="primary",
            use_container_width=True,
        ):
            st.session_state["active_popup_alert_id"] = None
            st.session_state["open_phone_dialog"] = True
            st.rerun()

    st.markdown("<hr style='margin: 2px 0 12px 0; border-color: #E1E6EC;' />", unsafe_allow_html=True)
    render_demo_notice()

    mode = st.session_state.get("data_mode", "mock")
    api_base_url = st.session_state.get("api_base_url", "https://localhost:8000")
    verify_ssl = bool(st.session_state.get("verify_ssl", False))
    streaming_enabled = bool(st.session_state.get("streaming_backend_enabled", False))
    local_alerts = st.session_state.get("alerts", [])
    local_cameras = st.session_state.get("cameras", [])
    local_video_clips = st.session_state.get("video_clips", {})

    if mode == "api" or streaming_enabled:
        _mount_ws_alerts_listener(api_base_url)

    with st.spinner("Камерын өгөгдлийг ачаалж байна..."):
        cameras, cam_err = get_cameras(mode, api_base_url, local_cameras)
        alerts, alert_err = get_alerts(mode, api_base_url, local_alerts)

    if cam_err or alert_err:
        st.error(cam_err or alert_err)
        st.info("Тохиргоо хэсгээс Жишээ горим руу шилжих эсвэл серверийг шалгана уу.")
        return

    cameras = cameras or []
    alerts = alerts or []
    sorted_alerts = sorted(alerts, key=lambda x: x["timestamp"], reverse=True)

    # Fetch real registered smartphone cameras (CAM-05, CAM-06, ...) when backend/streaming active
    mobile_cameras: List[Dict[str, Any]] = []
    if mode == "api" or streaming_enabled:
        fetched_mobile, _ = get_mobile_cameras(api_base_url, verify_ssl=verify_ssl)
        mobile_cameras = fetched_mobile
    else:
        mobile_cameras = [c for c in cameras if c.get("is_mobile")]

    main_cameras = [c for c in cameras if not c.get("is_mobile")][:4]
    all_selectable_cameras = list(main_cameras) + list(mobile_cameras)

    pending_cam_ids = {
        a["camera_id"]
        for a in sorted_alerts
        if a.get("review_status") == "Шалгах шаардлагатай"
    }

    feedback = st.session_state.pop("mob_action_feedback", None)
    if feedback:
        ok, msg = feedback
        if ok:
            st.success(msg)
        else:
            st.error(msg)

    # Main 2-column layout (2x2 Camera Grid | Compact Alert Panel)
    left_col, right_col = st.columns([2.25, 1], gap="medium")

    with left_col:
        cam_ids = [c["camera_id"] for c in all_selectable_cameras]
        selected_cam_id = st.session_state.get(
            "selected_camera_id", cam_ids[0] if cam_ids else "CAM-01"
        )
        if selected_cam_id not in cam_ids and cam_ids:
            selected_cam_id = cam_ids[0]

        t1, t2 = st.columns([2.1, 1.1])
        with t1:
            chosen_cam_id = st.selectbox(
                "Камер сонгох",
                options=cam_ids,
                index=cam_ids.index(selected_cam_id) if cam_ids else 0,
                format_func=lambda cid: next(
                    (f"{c['name']} ({c['status']})" for c in all_selectable_cameras if c["camera_id"] == cid),
                    cid,
                ),
            )
            st.session_state["selected_camera_id"] = chosen_cam_id

        selected_cam = next((c for c in all_selectable_cameras if c["camera_id"] == chosen_cam_id), None)

        with t2:
            st.markdown("<div style='height: 26px;'></div>", unsafe_allow_html=True)
            if st.button(
                "Жишээ илрүүлэлт үүсгэх",
                key="home_simulate_btn",
                type="primary",
                use_container_width=True,
                disabled=selected_cam is None,
            ):
                new_alert, new_clip = create_simulated_alert(
                    camera_id=selected_cam["camera_id"],
                    camera_location=selected_cam["location"],
                    existing_count=len(alerts),
                    camera_status=selected_cam["status"],
                    camera_name=selected_cam.get("name"),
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

                if "timeline" in selected_cam and isinstance(selected_cam["timeline"], list):
                    selected_cam["timeline"].insert(
                        0,
                        {
                            "time": datetime.now().strftime("%H:%M:%S"),
                            "event": f"[Жишээ] {new_alert['movement_summary']} ({new_alert['alert_id']})",
                            "score": new_alert["ml_score"],
                            "risk": new_alert["risk_level"],
                        },
                    )
                selected_cam["motion_status"] = "Анхааруулгатай"
                st.rerun()

        # 2x2 Camera Grid — Main 4 cameras completely unchanged in size
        for row_start in range(0, len(main_cameras), 2):
            row_cols = st.columns(2, gap="small")
            for idx, col in enumerate(row_cols):
                cam_idx = row_start + idx
                if cam_idx < len(main_cameras):
                    cam = main_cameras[cam_idx]
                    with col:
                        render_camera_view(
                            cam,
                            is_selected=(cam["camera_id"] == chosen_cam_id),
                            has_active_alert=(cam["camera_id"] in pending_cam_ids),
                            large=False,
                            show_expand_button=True,
                            key_prefix="home_cam",
                        )

        # Separate Smartphone Camera List ('Утаснаас холбосон камерууд')
        if (mode == "api" or streaming_enabled) and hasattr(st, "fragment"):
            @st.fragment(run_every=2)
            def _live_mobile_block() -> None:
                live_cams, _ = get_mobile_cameras(api_base_url, verify_ssl=verify_ssl)
                _render_connected_mobile_cameras_section(
                    mobile_cameras=live_cams,
                    chosen_cam_id=chosen_cam_id,
                    pending_cam_ids=pending_cam_ids,
                    api_base_url=api_base_url,
                    verify_ssl=verify_ssl,
                )

            _live_mobile_block()
        elif mobile_cameras or mode == "api" or streaming_enabled:
            _render_connected_mobile_cameras_section(
                mobile_cameras=mobile_cameras,
                chosen_cam_id=chosen_cam_id,
                pending_cam_ids=pending_cam_ids,
                api_base_url=api_base_url,
                verify_ssl=verify_ssl,
            )

    with right_col:
        render_alert_panel(
            alerts=alerts,
            mode=mode,
            api_base_url=api_base_url,
            local_alerts=local_alerts,
            key_prefix="home_panel",
        )

    # Bottom Section: Historical Incidents ("Өмнөх сэжигтэй үйл явдлууд")
    st.markdown(
        """
        <div style="margin-top:14px; padding-top:10px; border-top:1px solid #E1E6EC; margin-bottom:10px;
                    display:flex; justify-content:space-between; align-items:baseline;">
          <span style="font-size:0.95rem; font-weight:700; color:#1E3A5F;">Өмнөх сэжигтэй үйл явдлууд</span>
          <span style="font-size:0.76rem; color:#697586;">Сүүлийн шалгагдсан болон бүртгэгдсэн тохиолдлууд</span>
        </div>
        """,
        unsafe_allow_html=True,
    )

    historical_items = sorted_alerts[1:4] if len(sorted_alerts) > 1 else sorted_alerts
    h_cols = st.columns(3, gap="small")
    for idx, col in enumerate(h_cols):
        if idx < len(historical_items):
            with col:
                render_historical_incident_card(
                    historical_items[idx],
                    video_clips=local_video_clips,
                    key_prefix="home_hist",
                )

    # Deduplicated automatic trigger for genuinely new unreviewed alerts
    seen_ids = set(st.session_state.get("seen_popup_alert_ids", []))
    if st.session_state.get("active_popup_alert_id") is None and not st.session_state.get("open_phone_dialog"):
        first_unseen = next(
            (
                a
                for a in sorted_alerts
                if a.get("is_new")
                and a.get("review_status") == "Шалгах шаардлагатай"
                and a["alert_id"] not in seen_ids
            ),
            None,
        )
        if first_unseen is not None:
            seen_ids.add(first_unseen["alert_id"])
            st.session_state["seen_popup_alert_ids"] = list(seen_ids)
            st.session_state["active_popup_alert_id"] = first_unseen["alert_id"]

    # Ensure only one @st.dialog runs per script pass
    if st.session_state.get("open_phone_dialog"):
        render_phone_connect_dialog()
    else:
        active_popup_id = st.session_state.get("active_popup_alert_id")
        if active_popup_id:
            popup_alert = next((a for a in sorted_alerts if a["alert_id"] == active_popup_id), None)
            if popup_alert:
                toasted_ids = set(st.session_state.get("toasted_alert_ids", []))
                if active_popup_id not in toasted_ids:
                    cam_name = popup_alert.get("camera_name") or popup_alert["camera_id"]
                    st.toast(f"Шинэ анхааруулга: {popup_alert['alert_id']} ({cam_name})")
                    toasted_ids.add(active_popup_id)
                    st.session_state["toasted_alert_ids"] = list(toasted_ids)

                # Consume active_popup_alert_id on open so Escape / × never re-opens the same popup
                st.session_state["active_popup_alert_id"] = None
                clip_obj = local_video_clips.get(popup_alert.get("video_clip_id", ""))
                _show_alert_popup(popup_alert, clip_obj)
