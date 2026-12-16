"""
Simple, readable Plotly charts for the Reports page of SENTINEL AI.
Styled with enterprise light palette (#FFFFFF, #F5F7FA, #23466A, #326DA8, #C94C4C, #D69A35, #398263).
"""

from __future__ import annotations

from typing import Any, Dict, List
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go


ENTERPRISE_LAYOUT = dict(
    paper_bgcolor="#FFFFFF",
    plot_bgcolor="#F5F7FA",
    font=dict(family="Inter, sans-serif", color="#202B38", size=12),
    margin=dict(l=20, r=20, t=42, b=20),
    legend=dict(
        bgcolor="rgba(255,255,255,0.9)",
        font=dict(color="#202B38", size=11),
        orientation="h",
        yanchor="bottom",
        y=1.02,
        xanchor="right",
        x=1,
    ),
)

RISK_COLOR_MAP = {
    "Өндөр": "#C94C4C",
    "Дунд": "#D69A35",
    "Бага": "#326DA8",
}


def alerts_to_dataframe(alerts: List[Dict[str, Any]]) -> pd.DataFrame:
    """Convert alert records into a clean Pandas DataFrame."""
    if not alerts:
        return pd.DataFrame(
            columns=[
                "alert_id",
                "timestamp",
                "dt",
                "date",
                "camera_id",
                "camera_location",
                "ml_score",
                "score_pct",
                "risk_level",
                "review_status",
                "movement_summary",
            ]
        )

    df = pd.DataFrame(alerts)
    df["dt"] = pd.to_datetime(df["timestamp"], errors="coerce")
    df["date"] = df["dt"].dt.strftime("%Y-%m-%d")
    df["score_pct"] = (df["ml_score"].astype(float) * 100).round(0).astype(int)
    return df


def build_daily_alerts_chart(df: pd.DataFrame) -> go.Figure:
    """Daily alert statistics grouped by risk category."""
    if df.empty:
        fig = go.Figure()
        fig.update_layout(**ENTERPRISE_LAYOUT, title="Өдрийн анхааруулгын статистик")
        return fig

    grouped = (
        df.groupby(["date", "risk_level"], as_index=False)
        .size()
        .rename(columns={"size": "count"})
        .sort_values("date")
    )

    fig = px.bar(
        grouped,
        x="date",
        y="count",
        color="risk_level",
        color_discrete_map=RISK_COLOR_MAP,
        barmode="stack",
        labels={"date": "Огноо", "count": "Тоо", "risk_level": "Эрсдэл"},
        title="Өдрийн анхааруулгын статистик",
    )
    fig.update_layout(**ENTERPRISE_LAYOUT)
    fig.update_xaxes(showgrid=False)
    fig.update_yaxes(gridcolor="#E1E6EC", dtick=1)
    return fig


def build_risk_distribution_chart(df: pd.DataFrame) -> go.Figure:
    """Risk distribution donut chart."""
    if df.empty:
        fig = go.Figure()
        fig.update_layout(**ENTERPRISE_LAYOUT, title="Эрсдэлийн түвшний тархалт")
        return fig

    counts = (
        df["risk_level"]
        .value_counts()
        .rename_axis("risk_level")
        .reset_index(name="count")
    )

    fig = px.pie(
        counts,
        names="risk_level",
        values="count",
        hole=0.5,
        color="risk_level",
        color_discrete_map=RISK_COLOR_MAP,
        title="Эрсдэлийн түвшний тархалт",
    )
    fig.update_traces(
        textposition="inside",
        textinfo="percent+value",
        marker=dict(line=dict(color="#FFFFFF", width=2)),
    )
    fig.update_layout(**ENTERPRISE_LAYOUT)
    return fig


def build_weekly_trends_chart(df: pd.DataFrame) -> go.Figure:
    """Weekly trend comparing total alerts vs verified incidents."""
    if df.empty:
        fig = go.Figure()
        fig.update_layout(**ENTERPRISE_LAYOUT, title="Долоо хоногийн чиг хандлага")
        return fig

    daily_total = (
        df.groupby("date", as_index=False)
        .size()
        .rename(columns={"size": "Нийт анхааруулга"})
    )
    daily_verified = (
        df[df["review_status"] == "Баталгаажсан"]
        .groupby("date", as_index=False)
        .size()
        .rename(columns={"size": "Баталгаажсан"})
    )

    merged = pd.merge(daily_total, daily_verified, on="date", how="left").fillna(0)
    merged = merged.sort_values("date")

    fig = go.Figure()
    fig.add_trace(
        go.Scatter(
            x=merged["date"],
            y=merged["Нийт анхааруулга"],
            mode="lines+markers",
            name="Нийт анхааруулга",
            line=dict(color="#23466A", width=2.5),
        )
    )
    fig.add_trace(
        go.Scatter(
            x=merged["date"],
            y=merged["Баталгаажсан"],
            mode="lines+markers",
            name="Баталгаажсан",
            line=dict(color="#398263", width=2.5),
        )
    )
    fig.update_layout(**ENTERPRISE_LAYOUT, title="Долоо хоногийн чиг хандлага")
    fig.update_xaxes(showgrid=False)
    fig.update_yaxes(gridcolor="#E1E6EC", dtick=1)
    return fig
