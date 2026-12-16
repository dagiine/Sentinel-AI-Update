"""
Alert Management page (Анхааруулга) for SENTINEL AI.
Clean table view with filters for Camera, Date, Status, and Search,
plus direct navigation to Video Review and quick status updates.
"""

from __future__ import annotations

import html
import pandas as pd
import streamlit as st

from components.incident_card import (
    get_risk_tag_html,
    get_status_tag_html,
    render_demo_notice,
    render_top_header,
)
from services.api import get_alerts, post_alert_review

STATUS_FILTER_OPTIONS = [
    "Бүх төлөв",
    "Шалгах шаардлагатай",
    "Баталгаажсан",
    "Буруу анхааруулга",
    "Өндөр эрсдэл",
    "Дунд эрсдэл",
]

REVIEW_STATUS_OPTIONS = [
    "Шалгах шаардлагатай",
    "Баталгаажсан",
    "Буруу анхааруулга",
]


def render() -> None:
    """Render the clean tabular alert management page."""
    render_top_header(
        "Анхааруулга",
        "Шинэ болон өмнөх анхааруулгын жагсаалт — камер, огноо, төлөвөөр шүүх",
    )
    render_demo_notice()

    mode = st.session_state.get("data_mode", "mock")
    api_base_url = st.session_state.get("api_base_url", "http://localhost:8000")
    local_alerts = st.session_state.get("alerts", [])
    local_cameras = st.session_state.get("cameras", [])

    with st.spinner("Анхааруулгын жагсаалтыг ачаалж байна..."):
        alerts, err = get_alerts(mode, api_base_url, local_alerts)

    if err:
        st.error(err)
        return
    alerts = alerts or []
    if not alerts:
        st.info("Одоогоор анхааруулга бүртгэгдээгүй байна.")
        return

    dt_series = pd.to_datetime([a["timestamp"] for a in alerts], errors="coerce")
    min_date = dt_series.min().date()
    max_date = dt_series.max().date()

    cam_options = ["Бүх камер"] + [
        c.get("name") or f"{c['camera_id']} — {c['location']}" for c in local_cameras
    ]
    if len(cam_options) == 1:
        seen_cams = sorted({a["camera_id"] for a in alerts})
        cam_options.extend(seen_cams)

    # Filter Toolbar: Search | Camera | Status | Date
    c1, c2, c3, c4 = st.columns([1.3, 1.2, 1.1, 1.15])
    with c1:
        search_query = st.text_input(
            "Хайлт",
            placeholder="Жишээ: INC-2026-114 эсвэл CAM-02",
        ).strip().lower()
    with c2:
        selected_cam = st.selectbox("Камер", options=cam_options)
    with c3:
        selected_status = st.selectbox("Төлөв", options=STATUS_FILTER_OPTIONS)
    with c4:
        date_range = st.date_input(
            "Огноо",
            value=(min_date, max_date),
            min_value=min_date,
            max_value=max_date,
        )

    start_d = date_range[0] if isinstance(date_range, (tuple, list)) and len(date_range) >= 1 else min_date
    end_d = date_range[1] if isinstance(date_range, (tuple, list)) and len(date_range) >= 2 else start_d

    filtered = []
    for item in alerts:
        item_date = pd.to_datetime(item["timestamp"]).date()
        if item_date < start_d or item_date > end_d:
            continue

        item_cam_id = item["camera_id"]
        if selected_cam != "Бүх камер" and not selected_cam.startswith(item_cam_id):
            continue

        if selected_status == "Шалгах шаардлагатай" and item["review_status"] != "Шалгах шаардлагатай":
            continue
        elif selected_status == "Баталгаажсан" and item["review_status"] != "Баталгаажсан":
            continue
        elif selected_status == "Буруу анхааруулга" and item["review_status"] != "Буруу анхааруулга":
            continue
        elif selected_status == "Өндөр эрсдэл" and item["risk_level"] != "Өндөр":
            continue
        elif selected_status == "Дунд эрсдэл" and item["risk_level"] != "Дунд":
            continue

        if search_query:
            haystack = (
                f"{item['alert_id']} {item['camera_id']} {item.get('camera_name', '')} "
                f"{item['camera_location']} {item['movement_summary']}"
            ).lower()
            if search_query not in haystack:
                continue

        filtered.append(item)

    filtered.sort(key=lambda x: x["timestamp"], reverse=True)

    st.markdown(
        f"<div style='font-size:0.8rem; color:#697586; margin:4px 0 8px 0;'>Нийт <strong>{len(filtered)}</strong> анхааруулга</div>",
        unsafe_allow_html=True,
    )

    if not filtered:
        st.info("Сонгосон шүүлтүүрт тохирох анхааруулга олдсонгүй.")
        return

    h_cols = st.columns([1.15, 1.3, 1.35, 0.7, 0.95, 2.1, 1.25, 0.95])
    headers = ["ID", "Огноо, цаг", "Камер", "AI", "Эрсдэл", "Тайлбар", "Төлөв", "Үйлдэл"]
    for col, label in zip(h_cols, headers):
        col.markdown(
            f"<div style='font-size:0.74rem; font-weight:700; color:#1E3A5F; padding:6px 4px; border-bottom:2px solid #E1E6EC; background:#FFFFFF;'>{label}</div>",
            unsafe_allow_html=True,
        )

    for alert in filtered:
        score_pct = int(round(float(alert["ml_score"]) * 100))
        cam_name = alert.get("camera_name") or f"{alert['camera_id']} — {alert['camera_location']}"
        c_id, c_dt, c_cam, c_ai, c_risk, c_desc, c_stat, c_act = st.columns(
            [1.15, 1.3, 1.35, 0.7, 0.95, 2.1, 1.25, 0.95]
        )

        c_id.markdown(
            f"<div class='sg-mono' style='font-size:0.8rem; font-weight:700; color:#202B38; padding-top:6px;'>{html.escape(alert['alert_id'])}</div>",
            unsafe_allow_html=True,
        )
        c_dt.markdown(
            f"<div class='sg-mono' style='font-size:0.76rem; color:#697586; padding-top:6px;'>{html.escape(alert['timestamp'])}</div>",
            unsafe_allow_html=True,
        )
        c_cam.markdown(
            f"<div style='font-size:0.78rem; padding-top:6px; font-weight:600; color:#1E3A5F;'>{html.escape(cam_name)}</div>",
            unsafe_allow_html=True,
        )
        c_ai.markdown(
            f"<div class='sg-mono' style='font-size:0.8rem; font-weight:700; color:#1E3A5F; padding-top:6px;'>{score_pct}%</div>",
            unsafe_allow_html=True,
        )
        c_risk.markdown(f"<div style='padding-top:5px;'>{get_risk_tag_html(alert['risk_level'])}</div>", unsafe_allow_html=True)
        c_desc.markdown(
            f"<div style='font-size:0.78rem; color:#202B38; padding-top:4px;'>{html.escape(alert['movement_summary'])}</div>",
            unsafe_allow_html=True,
        )
        c_stat.markdown(f"<div style='padding-top:5px;'>{get_status_tag_html(alert['review_status'])}</div>", unsafe_allow_html=True)

        with c_act:
            if st.button("Шалгах", key=f"tbl_open_{alert['alert_id']}", use_container_width=True):
                st.session_state["selected_alert_id"] = alert["alert_id"]
                st.session_state["selected_camera_id"] = alert["camera_id"]
                st.session_state["current_page"] = "incident_details"
                st.rerun()

        st.markdown("<hr style='margin:4px 0; border:none; border-top:1px solid #E1E6EC;'/>", unsafe_allow_html=True)

    st.markdown("<div style='height: 10px;'></div>", unsafe_allow_html=True)
    with st.container():
        st.markdown(
            "<div class='sg-panel'><div class='sg-panel-header'>Төлөв хурдан шинэчлэх</div></div>",
            unsafe_allow_html=True,
        )
        e1, e2, e3 = st.columns([1.4, 1.4, 1])
        with e1:
            edit_id = st.selectbox(
                "Анхааруулга сонгох",
                options=[a["alert_id"] for a in filtered],
                key="alerts_quick_edit_id",
            )
        target_alert = next(a for a in filtered if a["alert_id"] == edit_id)
        with e2:
            curr_idx = REVIEW_STATUS_OPTIONS.index(target_alert["review_status"])
            new_status = st.selectbox(
                "Шинэ төлөв",
                options=REVIEW_STATUS_OPTIONS,
                index=curr_idx,
                key="alerts_quick_edit_status",
            )
        with e3:
            st.markdown("<div style='height: 26px;'></div>", unsafe_allow_html=True)
            if st.button("Хадгалах", type="primary", use_container_width=True):
                with st.spinner("Хадгалж байна..."):
                    ok, msg = post_alert_review(
                        alert_id=edit_id,
                        review_status=new_status,
                        employee_notes=target_alert.get("employee_notes", ""),
                        mode=mode,
                        api_base_url=api_base_url,
                        local_alerts=local_alerts,
                    )
                if ok:
                    st.success(msg)
                    st.rerun()
                else:
                    st.error(msg)
