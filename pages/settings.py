"""
Settings page (Тохиргоо) for SENTINEL AI.
Manages API settings, HTTPS Smartphone streaming setup, Demo mode toggle & reset,
Camera settings (Камерын тохиргоо), and ethical & privacy guidelines.
"""

from __future__ import annotations

import streamlit as st

from components.incident_card import render_ethics_notice, render_top_header
from services.api import DEFAULT_API_BASE_URL, check_backend_health
from services.mobile_camera import get_mobile_cameras
from services.mock_data import get_cloned_initial_state


def render() -> None:
    """Render the clean enterprise settings page."""
    render_top_header(
        "Тохиргоо",
        "API тохиргоо, утасны камерын HTTPS холболт болон камерын тохиргоо",
    )

    left_col, right_col = st.columns([1.15, 1], gap="medium")

    with left_col:
        st.markdown(
            "<div class='sg-panel'><div class='sg-panel-header'>API болон Демо горимын тохиргоо</div></div>",
            unsafe_allow_html=True,
        )

        current_mode = st.session_state.get("data_mode", "mock")
        mode_labels = {
            "mock": "Демо горим (Жишээ өгөгдөл)",
            "api": "FastAPI Backend горим (API)",
        }
        selected_mode = st.radio(
            "Системийн горим",
            options=["mock", "api"],
            index=0 if current_mode == "mock" else 1,
            format_func=lambda k: mode_labels[k],
        )

        api_url = st.text_input(
            "API хаяг (API_BASE_URL)",
            value=st.session_state.get("api_base_url", DEFAULT_API_BASE_URL),
            placeholder="https://localhost:8000",
        )

        st.markdown(
            "<div class='sg-panel' style='margin-top:8px;'><div class='sg-panel-header'>Утасны камер (HTTPS Streaming) тохиргоо</div></div>",
            unsafe_allow_html=True,
        )

        streaming_enabled = st.checkbox(
            "Утасны streaming backend шалгахыг идэвхжүүлэх",
            value=bool(st.session_state.get("streaming_backend_enabled", False)),
            help="Дотоод сүлжээнд FastAPI HTTPS сервер асаасан үед нүүр хуудсанд холбогдсон утасны камеруудыг харуулна.",
        )

        public_mobile_url = st.text_input(
            "Утас холбох HTTPS хаяг (QR код доторх хаяг)",
            value=st.session_state.get("public_mobile_url", ""),
            placeholder="https://192.168.1.10:8000",
            help="Гар утас ижил Wi-Fi сүлжээнээс хандах компьютерийн дотоод HTTPS хаягийг оруулна уу.",
        )

        verify_ssl = st.checkbox(
            "HTTPS сертификатыг хатуу шалгах (Self-signed туршилтын үед унтарсан байна)",
            value=bool(st.session_state.get("verify_ssl", False)),
        )

        b1, b2 = st.columns(2)
        with b1:
            if st.button("Тохиргоо хадгалах", type="primary", use_container_width=True):
                st.session_state["data_mode"] = selected_mode
                st.session_state["api_base_url"] = api_url.strip() or DEFAULT_API_BASE_URL
                st.session_state["streaming_backend_enabled"] = streaming_enabled
                st.session_state["public_mobile_url"] = public_mobile_url.strip().rstrip("/")
                st.session_state["verify_ssl"] = verify_ssl
                if selected_mode == "api" or streaming_enabled:
                    with st.spinner("Сервертэй холбогдож байна..."):
                        ok, msg = check_backend_health(st.session_state["api_base_url"])
                        mob_cams, mob_ok = get_mobile_cameras(
                            st.session_state["api_base_url"],
                            verify_ssl=verify_ssl,
                        )
                    st.session_state["api_connected"] = ok or mob_ok
                    if ok or mob_ok:
                        st.success(f"{msg} • Бүртгэлтэй утасны камер: {len(mob_cams)}")
                    else:
                        st.error(f"Холболт амжилтгүй: {msg}")
                else:
                    st.session_state["api_connected"] = False
                    st.success("Демо горим хадгалагдлаа.")

        with b2:
            if st.button("Холболт шалгах", use_container_width=True):
                with st.spinner("Шалгаж байна..."):
                    ok, msg = check_backend_health(api_url)
                    mob_cams, mob_ok = get_mobile_cameras(api_url, verify_ssl=verify_ssl)
                st.session_state["api_connected"] = ok or mob_ok
                if ok or mob_ok:
                    st.success(f"{msg} • Утасны суваг: {len(mob_cams)}")
                else:
                    st.error(msg)

        st.markdown(
            """
            <div class="sg-demo-note" style="margin-top:8px;">
              <strong>Орон нутагт HTTPS streaming асаах заавар:</strong><br/>
              1. <code>python backend/generate_dev_cert.py</code> (HTTPS гэрчилгээ үүсгэнэ)<br/>
              2. <code>uvicorn backend.server:app --host 0.0.0.0 --port 8000 --ssl-keyfile backend/certs/key.pem --ssl-certfile backend/certs/cert.pem</code>
            </div>
            """,
            unsafe_allow_html=True,
        )

        st.markdown("<div style='height: 6px;'></div>", unsafe_allow_html=True)

        if st.button("Демо өгөгдлийг анхны төлөвт сэргээх", use_container_width=True):
            fresh = get_cloned_initial_state()
            st.session_state["alerts"] = fresh["alerts"]
            st.session_state["cameras"] = fresh["cameras"]
            st.session_state["video_clips"] = fresh["video_clips"]
            st.session_state["selected_camera_id"] = fresh["cameras"][0]["camera_id"]
            st.session_state["selected_alert_id"] = fresh["alerts"][0]["alert_id"]
            st.session_state["seen_popup_alert_ids"] = []
            st.session_state["toasted_alert_ids"] = []
            st.session_state["active_popup_alert_id"] = None
            st.session_state["open_phone_dialog"] = False
            st.session_state["phone_pairing_session"] = None
            st.session_state["phone_pairing_error"] = None
            st.success("Демо өгөгдөл анхны байдалд сэргээгдлээ.")

    with right_col:
        st.markdown(
            "<div class='sg-panel'><div class='sg-panel-header'>Камерын тохиргоо</div></div>",
            unsafe_allow_html=True,
        )
        cameras = st.session_state.get("cameras", [])
        if not cameras:
            st.info("Камер бүртгэгдээгүй байна.")
        else:
            for cam in cameras:
                c_name, c_stat = st.columns([1.6, 1])
                with c_name:
                    new_loc = st.text_input(
                        f"{cam['camera_id']} байршил",
                        value=cam["location"],
                        key=f"cfg_loc_{cam['camera_id']}",
                    )
                with c_stat:
                    new_status = st.selectbox(
                        f"{cam['camera_id']} төлөв",
                        options=["Онлайн", "Офлайн"],
                        index=0 if cam["status"] == "Онлайн" else 1,
                        key=f"cfg_stat_{cam['camera_id']}",
                    )
                cam["location"] = new_loc.strip() or cam["location"]
                cam["name"] = f"{cam['camera_id']} — {cam['location']}"
                cam["status"] = new_status
                if new_status == "Офлайн":
                    cam["motion_status"] = "Холболт тасарсан"
                elif cam["motion_status"] == "Холболт тасарсан":
                    cam["motion_status"] = "Хэвийн"

            if st.button("Камерын тохиргоо хадгалах", use_container_width=True):
                st.session_state["cameras"] = cameras
                st.success("Камерын тохиргоо шинэчлэгдлээ.")

        st.markdown("<div style='height: 10px;'></div>", unsafe_allow_html=True)
        render_ethics_notice()
