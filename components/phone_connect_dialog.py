"""
Smartphone Camera Connection Dialog ('Утасны камер холбох') for SENTINEL AI.
Displays BOTH:
  - Crisp offline-capable SVG QR code (pointing to HTTPS /mobile/pair/{token})
  - One-time 6-digit pairing code (for manual entry on /mobile)
Shows instructions, expiration countdown, connection status ('Холбогдоогүй' until
real WebRTC frames arrive), 'QR код шинэчлэх' button, and 'Цонх хаах' button.
"""

from __future__ import annotations

import html
import secrets
import streamlit as st

from services.mobile_camera import (
    STATUS_CONNECTED,
    STATUS_CONNECTING,
    STATUS_DISCONNECTED,
    STATUS_DROPPED,
    cancel_mobile_pairing,
    create_mobile_pairing_session,
    get_mobile_pairing_status,
    is_https_url,
)
from services.qr_svg import generate_qr_svg


def _status_tag_html(status: str) -> str:
    if status == STATUS_CONNECTED:
        return f'<span class="sg-tag sg-tag-verified">{html.escape(status)}</span>'
    if status == STATUS_CONNECTING:
        return f'<span class="sg-tag sg-tag-warning">{html.escape(status)}</span>'
    if status == STATUS_DROPPED:
        return f'<span class="sg-tag sg-tag-critical">{html.escape(status)}</span>'
    return f'<span class="sg-tag sg-tag-neutral">{html.escape(status)}</span>'


def _format_code(code: str) -> str:
    digits = "".join(ch for ch in (code or "") if ch.isdigit())
    if len(digits) == 6:
        return f"{digits[:3]} {digits[3:]}"
    return code or "--- ---"


def _ensure_preview_code() -> str:
    code = st.session_state.get("phone_preview_code")
    if not code:
        code = f"{secrets.randbelow(900000) + 100000}"
        st.session_state["phone_preview_code"] = code
    return code


@st.dialog("Утасны камер холбох", width="medium")
def render_phone_connect_dialog() -> None:
    """Modal dialog displaying QR code, 6-digit pairing code, expiry, status, refresh, and close."""
    # Consume dialog trigger so Escape / × dismissal never re-opens on later page reruns
    st.session_state["open_phone_dialog"] = False

    api_base_url = st.session_state.get("api_base_url", "https://localhost:8000")
    public_mobile_url = st.session_state.get("public_mobile_url", "")
    verify_ssl = bool(st.session_state.get("verify_ssl", False))
    pairing = st.session_state.get("phone_pairing_session")

    st.markdown(
        """
        <div class="sg-demo-note" style="margin-bottom:10px;">
          <strong>Холболтын заавар:</strong> Утасны камераараа зүүн талын <strong>QR кодыг уншуулах</strong>
          эсвэл утасны хөтөч дээр <code>/mobile</code> хаягийг нээж баруун талын <strong>6 оронтой кодыг</strong>
          оруулна уу. Видео урсгал <strong>HTTPS + WebRTC</strong>-ээр дамжих ба зөвхөн таны зөвшөөрлөөр камер асна.
        </div>
        """,
        unsafe_allow_html=True,
    )

    cam_label = st.text_input(
        "Утасны камерын нэр",
        value=st.session_state.get("phone_cam_label_draft", "Утасны камер"),
        max_chars=48,
        placeholder="Жишээ: Утасны камер — Лангуу",
        key="phone_dialog_cam_label",
    )
    st.session_state["phone_cam_label_draft"] = cam_label

    # Auto-create real pairing session if backend streaming is active and no session yet
    if pairing is None and (
        st.session_state.get("data_mode") == "api"
        or st.session_state.get("streaming_backend_enabled")
    ):
        sess, err = create_mobile_pairing_session(
            api_base_url=api_base_url,
            camera_label=cam_label,
            public_mobile_base_url=public_mobile_url,
            verify_ssl=verify_ssl,
        )
        if sess:
            pairing = sess
            st.session_state["phone_pairing_session"] = sess
            st.session_state["phone_pairing_error"] = None
        else:
            st.session_state["phone_pairing_error"] = err

    # Poll real backend pairing status when a live session exists
    pair_token = (pairing or {}).get("pairing_token") or (pairing or {}).get("pairing_ref")
    if pairing and pair_token:
        live_info, poll_err = get_mobile_pairing_status(
            api_base_url=api_base_url,
            pairing_token=pair_token,
            verify_ssl=verify_ssl,
        )
        if live_info:
            pairing["status"] = live_info.get("status", STATUS_DISCONNECTED)
            pairing["remaining_sec"] = live_info.get("remaining_sec", 0)
            pairing["expired"] = bool(live_info.get("expired", False))
            pairing["connected_verified"] = bool(live_info.get("connected_verified", False))
            pairing["camera_name"] = live_info.get("camera_name", pairing.get("camera_name"))
            st.session_state["phone_pairing_session"] = pairing
        elif poll_err:
            st.session_state["phone_pairing_error"] = poll_err

    current_status = pairing.get("status", STATUS_DISCONNECTED) if pairing else STATUS_DISCONNECTED
    connected_verified = bool(pairing.get("connected_verified", False)) if pairing else False
    rem_sec = int(pairing.get("remaining_sec", 180)) if pairing else 180
    display_cam_name = (
        pairing.get("camera_name")
        if pairing
        else f"Дараагийн суваг (CAM-05) — {cam_label.strip() or 'Утасны камер'}"
    )

    st.markdown(
        f"""
        <div class="sg-panel" style="padding:10px 12px; margin-bottom:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
            <span style="font-size:0.8rem; color:#697586;">Холболтын төлөв:</span>
            {_status_tag_html(current_status if connected_verified or current_status != STATUS_CONNECTED else STATUS_CONNECTING)}
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:0.8rem; color:#202B38;">
            <span><strong>Төхөөрөмж:</strong> {html.escape(display_cam_name)}</span>
            <span style="color:#697586;">Хугацаа: <strong class="sg-mono">{rem_sec} сек</strong></span>
          </div>
        </div>
        """,
        unsafe_allow_html=True,
    )

    c_gen, c_ref = st.columns(2, gap="small")
    with c_gen:
        if st.button("QR код шинэчлэх", type="primary", use_container_width=True, key="phone_gen_qr_btn"):
            st.session_state["phone_pairing_error"] = None
            sess, err = create_mobile_pairing_session(
                api_base_url=api_base_url,
                camera_label=cam_label,
                public_mobile_base_url=public_mobile_url,
                verify_ssl=verify_ssl,
            )
            if sess:
                st.session_state["phone_pairing_session"] = sess
                st.session_state["streaming_backend_enabled"] = True
            else:
                st.session_state["phone_pairing_session"] = None
                st.session_state["phone_preview_code"] = f"{secrets.randbelow(900000) + 100000}"
                st.session_state["phone_pairing_error"] = err
            st.session_state["open_phone_dialog"] = True
            st.rerun()

    with c_ref:
        if st.button(
            "Төлөв шалгах",
            use_container_width=True,
            key="phone_refresh_status_btn",
        ):
            st.session_state["open_phone_dialog"] = True
            st.rerun()

    # Render BOTH QR code and 6-digit Pairing Code side by side
    is_live_session = bool(pairing and pairing.get("connect_url"))
    if is_live_session and pairing.get("expired"):
        st.error("Энэ QR болон pairing token-ийн хугацаа дууссан байна. «QR код шинэчлэх» дарна уу.")
    else:
        if is_live_session:
            connect_url = pairing["connect_url"]
            mobile_entry_url = pairing.get("mobile_entry_url") or (
                connect_url.rsplit("/mobile/", 1)[0] + "/mobile"
            )
            raw_code = pairing.get("pairing_code", "")
            qr_caption = (
                f"Нэг удаагийн хүчинтэй хугацаа: <strong>{rem_sec} сек</strong>"
                if not connected_verified
                else "WebRTC холболт баталгаажлаа"
            )
            code_badge = '<span class="sg-tag sg-tag-info">Нэг удаагийн код</span>'
        else:
            preview_base = (public_mobile_url or api_base_url or "https://localhost:8000").strip().rstrip("/")
            raw_code = _ensure_preview_code()
            connect_url = f"{preview_base}/mobile/pair/demo-preview"
            mobile_entry_url = f"{preview_base}/mobile"
            qr_caption = "Демо урьдчилсан харагдац (Backend шаардлагатай)"
            code_badge = '<span class="sg-tag sg-tag-neutral">Жишээ код (Демо)</span>'

        if connect_url and not is_https_url(connect_url) and "localhost" not in connect_url and "127.0.0.1" not in connect_url:
            st.warning("Анхаар: Утасны хөтөч дээр камер асаахын тулд HTTPS хаяг шаардлагатай.")

        qr_svg = generate_qr_svg(connect_url, module_px=5)
        formatted_code = _format_code(raw_code)

        col_qr, col_code = st.columns(2, gap="small")
        with col_qr:
            st.markdown(
                f"""
                <div class="sg-qr-box">
                  <div style="font-size:0.78rem; font-weight:700; color:#1E3A5F; margin-bottom:8px;">
                    QR кодоор холбох
                  </div>
                  {qr_svg}
                  <div style="font-size:0.72rem; color:#697586; margin-top:8px;">
                    {qr_caption}
                  </div>
                </div>
                """,
                unsafe_allow_html=True,
            )
        with col_code:
            st.markdown(
                f"""
                <div class="sg-code-box">
                  <div style="font-size:0.78rem; font-weight:700; color:#1E3A5F; margin-bottom:6px;">
                    Холболтын кодоор
                  </div>
                  {code_badge}
                  <div class="sg-pair-code">{html.escape(formatted_code)}</div>
                  <div style="font-size:0.72rem; color:#697586; line-height:1.4;">
                    Утасны хөтөчөөр орж оруулна уу:<br/>
                    <span class="sg-mono" style="color:#1E3A5F; word-break:break-all;">{html.escape(mobile_entry_url)}</span>
                  </div>
                </div>
                """,
                unsafe_allow_html=True,
            )

    err_msg = st.session_state.get("phone_pairing_error")
    if err_msg:
        st.warning(
            f"{err_msg}\n\n"
            "Бодит WebRTC сервер холбогдоогүй үед хэзээ ч хуурамчаар «Холбогдсон» болгож харуулахгүй. "
            "Орон нутагт `uvicorn backend.server:app` HTTPS серверийг асаана уу."
        )

    if connected_verified and current_status == STATUS_CONNECTED:
        st.success(
            f"{display_cam_name} WebRTC-ээр амжилттай холбогдлоо! «Утаснаас холбосон камерууд» жагсаалтад нэмэгдлээ."
        )

    if st.button("Цонх хаах", use_container_width=True, key="phone_cancel_btn"):
        if pairing and pair_token and not connected_verified:
            cancel_mobile_pairing(
                api_base_url=api_base_url,
                pairing_token=pair_token,
                verify_ssl=verify_ssl,
            )
        st.session_state["phone_pairing_session"] = None
        st.session_state["phone_pairing_error"] = None
        st.session_state["open_phone_dialog"] = False
        st.rerun()
