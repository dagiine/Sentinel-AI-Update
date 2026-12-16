"""
Enterprise Reporting page (5. Тайлан) for SENTINEL AI.
Includes total/pending/verified/false summary, date range filter,
simple Plotly charts (daily, weekly, risk distribution), and CSV export.
"""

from __future__ import annotations

import pandas as pd
import streamlit as st

from components.charts import (
    alerts_to_dataframe,
    build_daily_alerts_chart,
    build_risk_distribution_chart,
    build_weekly_trends_chart,
)
from components.incident_card import render_demo_notice, render_top_header
from services.api import get_alerts
from services.mock_data import compute_statistics


def render() -> None:
    """Render the reporting page."""
    render_top_header(
        "Тайлан ба статистик",
        "Огнооны хүрээгээр шүүсэн нэгдсэн статистик, график болон CSV экспорт",
    )
    render_demo_notice()

    mode = st.session_state.get("data_mode", "mock")
    api_base_url = st.session_state.get("api_base_url", "http://localhost:8000")
    local_alerts = st.session_state.get("alerts", [])

    with st.spinner("Тайлангийн өгөгдлийг ачаалж байна..."):
        alerts, err = get_alerts(mode, api_base_url, local_alerts)

    if err:
        st.error(err)
        return
    alerts = alerts or []

    df = alerts_to_dataframe(alerts)
    if df.empty:
        st.info("Тайлан гаргах өгөгдөл одоогоор алга байна.")
        return

    min_date = df["dt"].min().date()
    max_date = df["dt"].max().date()

    c1, c2, c3 = st.columns([1.1, 1.1, 1.1])
    with c1:
        start_date = st.date_input("Эхлэх огноо", value=min_date, min_value=min_date, max_value=max_date)
    with c2:
        end_date = st.date_input("Дуусах огноо", value=max_date, min_value=min_date, max_value=max_date)

    if start_date > end_date:
        st.warning("Эхлэх огноо нь дуусах огнооноос хойш байж болохгүй.")
        return

    mask = (df["dt"].dt.date >= start_date) & (df["dt"].dt.date <= end_date)
    filtered_df = df[mask].copy()
    filtered_ids = set(filtered_df["alert_id"].tolist())
    filtered_alerts = [a for a in alerts if a["alert_id"] in filtered_ids]

    with c3:
        st.markdown("<div style='height: 26px;'></div>", unsafe_allow_html=True)
        export_cols = [
            "alert_id",
            "timestamp",
            "camera_id",
            "camera_location",
            "ml_score",
            "risk_level",
            "review_status",
            "movement_summary",
            "employee_notes",
        ]
        export_df = pd.DataFrame(filtered_alerts)[export_cols] if filtered_alerts else pd.DataFrame(columns=export_cols)
        export_df = export_df.rename(
            columns={
                "alert_id": "ID",
                "timestamp": "Огноо цаг",
                "camera_id": "Камер",
                "camera_location": "Байршил",
                "ml_score": "AI оноо",
                "risk_level": "Эрсдэл",
                "review_status": "Шалгалтын төлөв",
                "movement_summary": "Хөдөлгөөний товч",
                "employee_notes": "Ажилтны тэмдэглэл",
            }
        )
        csv_bytes = export_df.to_csv(index=False).encode("utf-8-sig")
        st.download_button(
            label="CSV тайлан татах",
            data=csv_bytes,
            file_name=f"sentinel_ai_report_{start_date}_{end_date}.csv",
            mime="text/csv",
            type="primary",
            use_container_width=True,
        )

    # Restrained 4-metric summary strip
    stats = compute_statistics(filtered_alerts)
    m1, m2, m3, m4 = st.columns(4)
    for col, label, val in [
        (m1, "Нийт анхааруулга", stats["total_alerts"]),
        (m2, "Шалгагдаагүй", stats["pending_reviews"]),
        (m3, "Баталгаажсан", stats["verified_incidents"]),
        (m4, "Буруу анхааруулга", stats["false_alerts"]),
    ]:
        with col:
            st.markdown(
                f"""
                <div class="sg-panel" style="padding:10px 14px;">
                  <div style="font-size:0.76rem; color:#697586; font-weight:600;">{label}</div>
                  <div style="font-size:1.4rem; font-weight:700; color:#23466A; margin-top:2px;">{val}</div>
                </div>
                """,
                unsafe_allow_html=True,
            )

    col_left, col_right = st.columns([1.3, 1])
    with col_left:
        st.plotly_chart(build_daily_alerts_chart(filtered_df), use_container_width=True)
    with col_right:
        st.plotly_chart(build_risk_distribution_chart(filtered_df), use_container_width=True)

    st.plotly_chart(build_weekly_trends_chart(filtered_df), use_container_width=True)
