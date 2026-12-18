"""
Sentinel AI — Python STG-NF (Dec04_1858) Inference Engine.

Matches `src/lib/stgNfEngine.ts` mathematically so pose sequences scored
by the Python backend produce the same raw NLL (bits/dim), kinematics signals,
and risk levels (`Өндөр` / `Дунд` / `Бага`) as the browser engine.

Pure Python standard library implementation (no C extensions required to run).
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal, Sequence

STG_NF_MODEL_ID = "Dec04_1858"
STG_NF_SEQ_LEN = 24
STG_NF_NUM_JOINTS_18 = 18
STG_NF_PRIOR_MU = 3.0

# COCO-17 [0..16] -> OpenPose-18 mapping (index 17 is synthetic neck midpoint of shoulders 5 & 6)
OPENPOSE18_ORDER: tuple[int, ...] = (
    0, 17, 6, 8, 10, 5, 7, 9, 12, 14, 16, 11, 13, 15, 2, 1, 4, 3
)

EPS_BN = 1e-5
LN_2PI = math.log(2.0 * math.pi)
LN_2 = math.log(2.0)
TV = STG_NF_SEQ_LEN * STG_NF_NUM_JOINTS_18  # 432

RiskLevel = Literal["Өндөр", "Дунд", "Бага"]
ShopliftingSignal = Literal[
    "concealment",
    "shelf_reach",
    "look_around",
    "crouch",
    "abrupt_motion",
]

WEIGHTS_PATH = Path(__file__).resolve().parent / "models" / "stg_nf_dec04_1858_weights.json"
_WEIGHTS_CACHE: list[dict[str, list[float]]] | None = None


def load_weights(path: Path = WEIGHTS_PATH) -> list[dict[str, list[float]]]:
    """Load and cache the 8-layer Dec04_1858 normalizing-flow checkpoint weights."""
    global _WEIGHTS_CACHE
    if path == WEIGHTS_PATH and _WEIGHTS_CACHE is not None:
        return _WEIGHTS_CACHE
    with path.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    if path == WEIGHTS_PATH:
        _WEIGHTS_CACHE = data
    return data


@dataclass
class WindowKinematics:
    motion_intensity: float = 0.0
    torso_turns: int = 0
    wrist_speed: float = 0.0
    peak_wrist_speed: float = 0.0
    reach_extension: float = 0.0
    concealment_score: float = 0.0
    head_scan_score: float = 0.0
    crouch_score: float = 0.0
    shoplifting_score: float = 0.0
    signals: list[ShopliftingSignal] = field(default_factory=list)


def nll_to_ai_probability(
    nll: float,
    motion_or_kinematics: float | WindowKinematics = 0.0,
    baseline_nll: float | None = None,
) -> float:
    """Convert raw STG-NF NLL (bits/dim) + pose kinematics into bounded [0, 1] AI score."""
    if not math.isfinite(nll):
        return 0.0

    if isinstance(motion_or_kinematics, WindowKinematics):
        motion_intensity = motion_or_kinematics.motion_intensity
        shoplift_boost = motion_or_kinematics.shoplifting_score
    else:
        motion_intensity = float(motion_or_kinematics)
        shoplift_boost = 0.0

    nll_spike = (
        max(0.0, nll - baseline_nll)
        if baseline_nll is not None and math.isfinite(baseline_nll)
        else 0.0
    )

    z = (
        (nll - 2.48) * 2.4
        - 0.5
        + min(1.4, nll_spike * 2.15)
        + min(0.45, motion_intensity * 0.7)
        + min(3.1, shoplift_boost * 2.65)
    )
    sig = 1.0 / (1.0 + math.exp(-z))
    return max(0.04, min(0.99, round(sig, 4)))


def ai_prob_to_risk_level(ai_prob: float, nll: float | None = None) -> RiskLevel:
    if ai_prob >= 0.70 or (nll is not None and nll >= 2.55):
        return "Өндөр"
    if ai_prob >= 0.52 or (nll is not None and nll >= 2.32):
        return "Дунд"
    return "Бага"


def preprocess_coco17_window(
    window24: Sequence[Sequence[Sequence[float]]],
    vid_width: int = 856,
    vid_height: int = 480,
) -> list[float]:
    """Convert 24 frames of COCO-17 [x, y, conf] into normalized flat (2 * 24 * 18) vector."""
    if len(window24) != STG_NF_SEQ_LEN:
        raise ValueError(f"Expected {STG_NF_SEQ_LEN} frames, got {len(window24)}")

    max_coord = 0.0
    for frame in window24:
        if len(frame) != 17:
            raise ValueError("Each frame needs 17 COCO keypoints")
        for kp in frame:
            if len(kp) < 3 or not all(math.isfinite(float(c)) for c in kp[:3]):
                raise ValueError("Non-finite keypoints")
            conf = float(kp[2])
            if conf < 0.0 or conf > 1.001:
                raise ValueError("Keypoint confidence must be in [0, 1]")
            max_coord = max(max_coord, abs(float(kp[0])), abs(float(kp[1])))

    is_normalized_01 = max_coord <= 2.0
    aspect_scale = (
        (vid_width / vid_height) / (856.0 / 480.0)
        if is_normalized_01 and vid_width > 0 and vid_height > 0
        else 1.0
    )

    xs = [0.0] * TV
    ys = [0.0] * TV
    sum_x = 0.0
    sum_y = 0.0

    for t in range(STG_NF_SEQ_LEN):
        f = window24[t]
        neck_x = 0.5 * (float(f[5][0]) + float(f[6][0]))
        neck_y = 0.5 * (float(f[5][1]) + float(f[6][1]))
        base = t * STG_NF_NUM_JOINTS_18
        for v, src_idx in enumerate(OPENPOSE18_ORDER):
            raw_x = neck_x if src_idx == 17 else float(f[src_idx][0])
            raw_y = neck_y if src_idx == 17 else float(f[src_idx][1])
            nx = raw_x * aspect_scale if is_normalized_01 else raw_x / 856.0
            ny = raw_y if is_normalized_01 else raw_y / 480.0
            xs[base + v] = nx
            ys[base + v] = ny
            sum_x += nx
            sum_y += ny

    mean_x = sum_x / TV
    mean_y = sum_y / TV
    var_y = sum((y - mean_y) ** 2 for y in ys)
    std_y = math.sqrt(var_y / TV)
    if not (std_y > 1e-6 and math.isfinite(std_y)):
        raise ValueError("Degenerate pose: zero vertical variation")

    out = [0.0] * (2 * TV)
    for i in range(TV):
        out[i] = (xs[i] - mean_x) / std_y
        out[TV + i] = (ys[i] - mean_y) / std_y
    return out


def _apply_bn2d(
    src: list[float],
    dst: list[float],
    c_count: int,
    w: list[float],
    b: list[float],
    mean: list[float],
    variance: list[float],
) -> None:
    for c in range(c_count):
        scale = w[c] / math.sqrt(variance[c] + EPS_BN)
        m = mean[c]
        bias = b[c]
        off = c * TV
        for i in range(TV):
            dst[off + i] = (src[off + i] - m) * scale + bias


def score_stg_nf_preprocessed(x_normalized: Sequence[float]) -> float:
    """Exact forward pass matching `STG_NF.normal_flow` in Dec04_1858__checkpoint.pth.tar."""
    weights = load_weights()
    z0 = list(x_normalized[:TV])
    z1 = list(x_normalized[TV : 2 * TV])
    logdet = 0.0

    gcn_out = [0.0] * (2 * TV)
    tcn0_out = [0.0] * (2 * TV)
    tcn2_out = [0.0] * (2 * TV)
    tcn3_out = [0.0] * (2 * TV)
    res_tmp = [0.0] * (2 * TV)
    res_out = [0.0] * (2 * TV)

    t_len = STG_NF_SEQ_LEN
    v_len = STG_NF_NUM_JOINTS_18

    for layer_idx, lw in enumerate(weights):
        # 1. ActNorm2d
        exp0 = math.exp(lw["actnormLogs"][0])
        exp1 = math.exp(lw["actnormLogs"][1])
        ab0 = lw["actnormBias"][0]
        ab1 = lw["actnormBias"][1]
        for i in range(TV):
            z0[i] = (z0[i] + ab0) * exp0
            z1[i] = (z1[i] + ab1) * exp1
        logdet += (lw["actnormLogs"][0] + lw["actnormLogs"][1]) * TV

        # 2. Permute2d (swap channels)
        z0, z1 = z1, z0

        # 3a. Residual branch (present for layer_idx >= 1)
        if layer_idx > 0 and "res0W" in lw:
            for c in range(2):
                rw = lw["res0W"][c]
                rb = lw["res0B"][c]
                off = c * TV
                for i in range(TV):
                    res_tmp[off + i] = rw * z0[i] + rb
            _apply_bn2d(
                res_tmp,
                res_out,
                2,
                lw["res1W"],
                lw["res1B"],
                lw["res1Mean"],
                lw["res1Var"],
            )
        else:
            for i in range(2 * TV):
                res_out[i] = 0.0

        # 3b. GCN: uniform A_mean over vertices + Conv2d(1 -> 2, 1x1)
        gw0, gw1 = lw["gcnWeight"][0], lw["gcnWeight"][1]
        gb0, gb1 = lw["gcnBias"][0], lw["gcnBias"][1]
        for t in range(t_len):
            s0 = 0.0
            s1 = 0.0
            t_off = t * v_len
            for v in range(v_len):
                val = z0[t_off + v]
                s0 += gw0 * val + gb0
                s1 += gw1 * val + gb1
            m0 = s0 / v_len
            m1 = s1 / v_len
            for v in range(v_len):
                gcn_out[t_off + v] = m0
                gcn_out[TV + t_off + v] = m1

        # 3c. TCN block: BN -> ReLU -> Conv2d(k=(13,1), pad=(6,0)) -> BN
        _apply_bn2d(
            gcn_out,
            tcn0_out,
            2,
            lw["tcn0W"],
            lw["tcn0B"],
            lw["tcn0Mean"],
            lw["tcn0Var"],
        )
        for i in range(2 * TV):
            if tcn0_out[i] < 0.0:
                tcn0_out[i] = 0.0

        tcn2_w = lw["tcn2W"]
        tcn2_b = lw["tcn2B"]
        for oc in range(2):
            oc_off = oc * TV
            bias = tcn2_b[oc]
            for t in range(t_len):
                tv_base = oc_off + t * v_len
                for v in range(v_len):
                    acc = bias
                    for ic in range(2):
                        ic_off = ic * TV
                        w_base = (oc * 2 + ic) * 13
                        for k in range(13):
                            tt = t + k - 6
                            if 0 <= tt < t_len:
                                acc += tcn2_w[w_base + k] * tcn0_out[ic_off + tt * v_len + v]
                    tcn2_out[tv_base + v] = acc

        _apply_bn2d(
            tcn2_out,
            tcn3_out,
            2,
            lw["tcn3W"],
            lw["tcn3B"],
            lw["tcn3Mean"],
            lw["tcn3Var"],
        )

        # Affine coupling update
        for i in range(TV):
            shift_val = tcn3_out[i] + res_out[i]
            shift = shift_val if shift_val > 0.0 else 0.0

            scale_logit_val = tcn3_out[TV + i] + res_out[TV + i]
            scale_logit = scale_logit_val if scale_logit_val > 0.0 else 0.0
            scale = 1.0 / (1.0 + math.exp(-(scale_logit + 2.0))) + 1e-6

            z1[i] = (z1[i] + shift) * scale
            logdet += math.log(scale)

    # Standard Gaussian prior with mean R = 3.0, logs = 0.0
    log_likelihood = 0.0
    for i in range(TV):
        d0 = z0[i] - STG_NF_PRIOR_MU
        d1 = z1[i] - STG_NF_PRIOR_MU
        log_likelihood += -0.5 * (d0 * d0 + LN_2PI) + -0.5 * (d1 * d1 + LN_2PI)

    return -(logdet + log_likelihood) / (LN_2 * 2 * TV)


def _eval_arm_concealment(pts: list[tuple[int, float, float]]) -> tuple[float, float]:
    if len(pts) < 6:
        return 0.0, 0.0
    max_reach = max(d for _, d, _ in pts)
    min_tuck = min(d for _, d, _ in pts)
    swing_delta = max_reach - min_tuck

    ordered_conceal = 0.0
    for i in range(len(pts)):
        if pts[i][1] >= 1.2:
            tuck_hold = 0
            max_drop = 0.0
            for j in range(i + 1, len(pts)):
                best_drop = max(pts[i][1] - pts[j][1], pts[i][2] - pts[j][2])
                if (pts[j][1] <= 0.68 or pts[j][2] <= 0.58) and best_drop >= 0.58:
                    tuck_hold += 1
                    max_drop = max(max_drop, best_drop)
            if tuck_hold >= 2 and max_drop >= 0.58:
                ordered_conceal = max(ordered_conceal, (max_drop - 0.38) * 1.15)

    swing_signal = (swing_delta - 0.58) * 0.65 if max_reach >= 1.2 and swing_delta > 0.72 else 0.0
    return max_reach, min(1.0, max(0.0, max(ordered_conceal, swing_signal)))


def compute_window_kinematics(
    window24: Sequence[Sequence[Sequence[float]]],
) -> WindowKinematics:
    torso_turns = 0
    prev_dir = 0.0
    total_wrist_dist = 0.0
    total_body_dist = 0.0
    valid_steps = 0

    step_wrist_speeds: list[float] = []
    l_torso_dists: list[tuple[int, float, float]] = []
    r_torso_dists: list[tuple[int, float, float]] = []
    torso_heights: list[float] = []
    shoulder_ys: list[float] = []
    nose_offsets: list[float] = []

    prev_nose_sign = 0
    head_scans = 0
    elevated_reach_frames = 0

    for t, f in enumerate(window24):
        nose, ls, rs, lw, rw, lh, rh = f[0], f[5], f[6], f[9], f[10], f[11], f[12]
        has_shoulders = ls[2] > 0.28 and rs[2] > 0.28
        has_hips = lh[2] > 0.28 and rh[2] > 0.28

        sho_cx = 0.5 * (ls[0] + rs[0]) if has_shoulders else nose[0]
        sho_cy = 0.5 * (ls[1] + rs[1]) if has_shoulders else nose[1] + 0.08
        shoulder_w = math.hypot(rs[0] - ls[0], rs[1] - ls[1]) if has_shoulders else 0.1
        hip_cx = 0.5 * (lh[0] + rh[0]) if has_hips else sho_cx
        hip_cy = 0.5 * (lh[1] + rh[1]) if has_hips else sho_cy + max(0.22, shoulder_w * 1.35)

        torso_h = abs(hip_cy - sho_cy)
        if has_shoulders and has_hips and torso_h > 0.03:
            torso_heights.append(torso_h)
        if has_shoulders:
            shoulder_ys.append(sho_cy)

        body_ref = max(0.05, shoulder_w, torso_h * 0.65)
        direction = rs[0] - ls[0]
        if has_shoulders and shoulder_w > 0.04:
            if t > 0 and (
                (prev_dir > 0.035 and direction < -0.035)
                or (prev_dir < -0.035 and direction > 0.035)
            ):
                torso_turns += 1
            if abs(direction) > 0.03:
                prev_dir = direction

        if nose[2] > 0.28 and has_shoulders:
            n_off = (nose[0] - sho_cx) / body_ref
            nose_offsets.append(n_off)
            sign = 1 if n_off > 0.22 else (-1 if n_off < -0.22 else 0)
            if sign != 0:
                if prev_nose_sign != 0 and sign != prev_nose_sign:
                    head_scans += 1
                prev_nose_sign = sign

        torso_cx = sho_cx * 0.45 + hip_cx * 0.55
        torso_cy = sho_cy * 0.42 + hip_cy * 0.58

        if lw[2] > 0.28:
            d_t = math.hypot(lw[0] - torso_cx, lw[1] - torso_cy) / body_ref
            d_h = math.hypot(lw[0] - hip_cx, lw[1] - hip_cy) / body_ref
            l_torso_dists.append((t, d_t, d_h))
            if d_t > 1.32 or lw[1] < sho_cy - 0.02:
                elevated_reach_frames += 1

        if rw[2] > 0.28:
            d_t = math.hypot(rw[0] - torso_cx, rw[1] - torso_cy) / body_ref
            d_h = math.hypot(rw[0] - hip_cx, rw[1] - hip_cy) / body_ref
            r_torso_dists.append((t, d_t, d_h))
            if d_t > 1.32 or rw[1] < sho_cy - 0.02:
                elevated_reach_frames += 1

        if t > 0:
            prev = window24[t - 1]
            step_w = 0.0
            if lw[2] > 0.28 and prev[9][2] > 0.28:
                step_w = max(step_w, math.hypot(lw[0] - prev[9][0], lw[1] - prev[9][1]) / body_ref)
            if rw[2] > 0.28 and prev[10][2] > 0.28:
                step_w = max(step_w, math.hypot(rw[0] - prev[10][0], rw[1] - prev[10][1]) / body_ref)
            if step_w > 0.0:
                total_wrist_dist += step_w
                step_wrist_speeds.append(step_w)
                valid_steps += 1

            if has_hips and prev[11][2] > 0.28 and prev[12][2] > 0.28:
                p_hip_cx = 0.5 * (prev[11][0] + prev[12][0])
                p_hip_cy = 0.5 * (prev[11][1] + prev[12][1])
                total_body_dist += math.hypot(hip_cx - p_hip_cx, hip_cy - p_hip_cy) / body_ref

    wrist_speed = total_wrist_dist / valid_steps if valid_steps > 0 else 0.0
    peak_wrist_speed = wrist_speed
    if len(step_wrist_speeds) >= 3:
        for i in range(len(step_wrist_speeds) - 2):
            avg3 = (step_wrist_speeds[i] + step_wrist_speeds[i + 1] + step_wrist_speeds[i + 2]) / 3.0
            if avg3 > peak_wrist_speed:
                peak_wrist_speed = avg3
    elif step_wrist_speeds:
        peak_wrist_speed = max(step_wrist_speeds)

    l_reach, l_conc = _eval_arm_concealment(l_torso_dists)
    r_reach, r_conc = _eval_arm_concealment(r_torso_dists)
    reach_extension = max(l_reach, r_reach)
    concealment_score = min(1.0, max(l_conc, r_conc))

    nose_span = max(nose_offsets) - min(nose_offsets) if len(nose_offsets) >= 6 else 0.0
    effective_scans = head_scans if (head_scans >= 2 or (head_scans >= 1 and torso_turns >= 1)) else 0
    head_scan_score = min(
        1.0,
        effective_scans * 0.35
        + ((nose_span - 0.5) * 0.85 if nose_span > 0.55 else 0.0)
        + torso_turns * 0.25,
    )

    crouch_score = 0.0
    if len(torso_heights) >= 8:
        max_h, min_h = max(torso_heights), min(torso_heights)
        if max_h > 0.06:
            compression = (max_h - min_h) / max_h
            if compression > 0.24:
                crouch_score = min(1.0, (compression - 0.22) * 2.2)
    if len(shoulder_ys) >= 8:
        drop_y = max(shoulder_ys) - min(shoulder_ys)
        if drop_y > 0.18:
            crouch_score = max(crouch_score, min(1.0, (drop_y - 0.16) * 2.4))

    body_speed = total_body_dist / max(1, len(window24) - 1)
    motion_intensity = round(
        wrist_speed * 0.5 + peak_wrist_speed * 0.3 + body_speed * 0.2 + torso_turns * 0.12,
        4,
    )

    reach_signal = 0.38 if (reach_extension > 1.25 or elevated_reach_frames >= 6) else 0.0
    burst_signal = min(0.65, (peak_wrist_speed - 0.24) * 1.65) if peak_wrist_speed > 0.28 else 0.0
    shoplifting_score = round(
        min(
            1.35,
            concealment_score * 0.85
            + head_scan_score * 0.45
            + crouch_score * 0.42
            + reach_signal * 0.42
            + burst_signal * 0.45,
        ),
        4,
    )

    signals: list[ShopliftingSignal] = []
    if concealment_score >= 0.4:
        signals.append("concealment")
    if reach_extension >= 1.25 or elevated_reach_frames >= 6:
        signals.append("shelf_reach")
    if head_scan_score >= 0.38 or torso_turns >= 1:
        signals.append("look_around")
    if crouch_score >= 0.28:
        signals.append("crouch")
    if peak_wrist_speed >= 0.28 or wrist_speed >= 0.2:
        signals.append("abrupt_motion")

    return WindowKinematics(
        motion_intensity=motion_intensity,
        torso_turns=torso_turns,
        wrist_speed=round(wrist_speed, 4),
        peak_wrist_speed=round(peak_wrist_speed, 4),
        reach_extension=round(reach_extension, 3),
        concealment_score=round(concealment_score, 3),
        head_scan_score=round(head_scan_score, 3),
        crouch_score=round(crouch_score, 3),
        shoplifting_score=shoplifting_score,
        signals=signals,
    )


def build_person_behavior_text(
    person_id: str,
    peak_ai_pct: int,
    torso_turns: int,
    wrist_speed: float,
    peak_start_sec: float,
    peak_end_sec: float,
    signals: Sequence[ShopliftingSignal] = (),
) -> dict[str, str]:
    time_label = f"{peak_start_sec:.1f}–{peak_end_sec:.1f}"
    cue_mn: list[str] = []
    cue_en: list[str] = []

    if "concealment" in signals:
        cue_mn.append("бараа руу сунгаж бие/халаас орчимд нуух чиглэлтэй гарын шилжилт")
        cue_en.append("reach-to-conceal wrist trajectory near torso/pocket")
    if "shelf_reach" in signals and "concealment" not in signals:
        cue_mn.append("тавиур руу сунжсан гарын өргөтгөл")
        cue_en.append("extended arm reach toward display")
    if "look_around" in signals:
        cue_mn.append("эргэн тойрноо ажиглан эргэх хөдөлгөөн")
        cue_en.append("vigilant torso/head look-around")
    if "crouch" in signals:
        cue_mn.append("доош бөхийх/нуугдах байрлалын өөрчлөлт")
        cue_en.append("low-shelf crouch/lean compression")
    if "abrupt_motion" in signals:
        cue_mn.append(f"огцом гарын хурд ({wrist_speed:.2f}x)")
        cue_en.append(f"abrupt wrist velocity ({wrist_speed:.2f}x)")

    if peak_ai_pct >= 70:
        mn_body = (
            ", ".join(cue_mn)
            if cue_mn
            else f"их бие {torso_turns} удаа эргэж, гарын хөдөлгөөн ({wrist_speed:.2f}x) огцом өөрчлөгдсөн"
        )
        en_body = (
            ", ".join(cue_en)
            if cue_en
            else f"torso rotated {torso_turns}x with abrupt wrist motion ({wrist_speed:.2f}x)"
        )
        return {
            "mn": f"{time_label} сек орчимд сэжигтэй үйлдэл илэрлээ: {mn_body}. Бичлэгийг шалгана уу.",
            "en": f"Suspicious pattern at {time_label}s: {en_body}. Manual review recommended.",
        }
    if peak_ai_pct >= 45:
        mn_body = (
            ", ".join(cue_mn)
            if cue_mn
            else f"дунд зэргийн хөдөлгөөний өөрчлөлт ({torso_turns} эргэлт, гарын шилжилт {wrist_speed:.2f}x)"
        )
        en_body = (
            ", ".join(cue_en)
            if cue_en
            else f"moderate posture shifts ({torso_turns} turns, wrist motion {wrist_speed:.2f}x)"
        )
        return {
            "mn": f"{time_label} сек орчимд анхаарал татах хөдөлгөөн ({mn_body}) ажиглагдсан.",
            "en": f"Moderate suspicious posture around {time_label}s ({en_body}).",
        }
    return {
        "mn": f"{person_id}-ийн хөдөлгөөн {time_label} сек хугацаанд тогтвортой, хэвийн зорчилтын траекторитай байна.",
        "en": f"Subject {person_id} shows steady, normal walking/browsing posture across {time_label}s.",
    }


def score_person_tracks(
    tracks: dict[str, Sequence[Sequence[Sequence[float]]]],
    sample_fps: float = 15.0,
    vid_width: int = 856,
    vid_height: int = 480,
    stride: int = 4,
) -> dict[str, Any]:
    """Score one or more tracked subjects' COCO-17 pose sequences with Dec04_1858."""
    windows: list[dict[str, Any]] = []
    people: list[dict[str, Any]] = []
    invalid_windows = 0

    for person_id, frames in tracks.items():
        if len(frames) < STG_NF_SEQ_LEN:
            continue
        raw_wins: list[tuple[int, int, float, WindowKinematics]] = []
        for offset in range(0, len(frames) - STG_NF_SEQ_LEN + 1, max(1, stride)):
            win24 = frames[offset : offset + STG_NF_SEQ_LEN]
            try:
                prep = preprocess_coco17_window(win24, vid_width, vid_height)
                nll = score_stg_nf_preprocessed(prep)
                if not math.isfinite(nll):
                    invalid_windows += 1
                    continue
                kin = compute_window_kinematics(win24)
                raw_wins.append((offset, offset + STG_NF_SEQ_LEN - 1, nll, kin))
            except ValueError:
                invalid_windows += 1

        if not raw_wins:
            continue

        sorted_nlls = sorted(r[2] for r in raw_wins)
        baseline_nll = sorted_nlls[len(sorted_nlls) // 4] if len(raw_wins) >= 3 else None

        p_wins: list[dict[str, Any]] = []
        for s_idx, e_idx, nll, kin in raw_wins:
            ai_prob = nll_to_ai_probability(nll, kin, baseline_nll)
            meta = {
                "person_id": person_id,
                "start_frame": s_idx,
                "end_frame": e_idx,
                "start_sec": round(s_idx / sample_fps, 2),
                "end_sec": round((e_idx + 1) / sample_fps, 2),
                "nll": round(nll, 4),
                "ai_probability": ai_prob,
                "motion_intensity": kin.motion_intensity,
                "torso_turn_count": kin.torso_turns,
                "wrist_speed": kin.wrist_speed,
                "concealment_score": kin.concealment_score,
                "head_scan_score": kin.head_scan_score,
                "crouch_score": kin.crouch_score,
                "signals": list(kin.signals),
            }
            p_wins.append(meta)
            windows.append(meta)

        p_peak = max(p_wins, key=lambda w: (w["ai_probability"], w["nll"]))
        mean_nll = sum(w["nll"] for w in p_wins) / len(p_wins)
        peak_ai_pct = round(p_peak["ai_probability"] * 100)
        merged_signals: list[ShopliftingSignal] = list(
            dict.fromkeys(
                sig
                for w in p_wins
                if w is p_peak or w["ai_probability"] >= 0.52
                for sig in w["signals"]
            )
        )
        max_turns = max(w["torso_turn_count"] for w in p_wins)
        max_wrist = max(w["wrist_speed"] for w in p_wins)
        risk = ai_prob_to_risk_level(p_peak["ai_probability"], p_peak["nll"])
        behavior = build_person_behavior_text(
            person_id,
            peak_ai_pct,
            max_turns,
            max_wrist,
            p_peak["start_sec"],
            p_peak["end_sec"],
            merged_signals,
        )
        people.append(
            {
                "person_id": person_id,
                "frames_count": len(frames),
                "windows_count": len(p_wins),
                "first_sec": 0.0,
                "last_sec": round(len(frames) / sample_fps, 1),
                "peak_start_sec": p_peak["start_sec"],
                "peak_end_sec": p_peak["end_sec"],
                "peak_nll": round(p_peak["nll"], 4),
                "mean_nll": round(mean_nll, 4),
                "peak_ai_pct": peak_ai_pct,
                "risk_level": risk,
                "is_flagged": risk != "Бага",
                "torso_turns": max_turns,
                "wrist_speed": max_wrist,
                "signals": merged_signals,
                "behavior_mn": behavior["mn"],
                "behavior_en": behavior["en"],
            }
        )

    if not windows:
        raise ValueError("No valid 24-frame pose windows found in input tracks.")

    windows.sort(key=lambda w: w["start_sec"])
    people.sort(key=lambda p: p["peak_ai_pct"], reverse=True)
    peak = max(windows, key=lambda w: (w["ai_probability"], w["nll"]))
    peak_sec = round(0.5 * (peak["start_sec"] + peak["end_sec"]), 2)

    return {
        "model_source": STG_NF_MODEL_ID,
        "engine": "python-stg-nf",
        "score_type": "nll_bits_per_dimension",
        "anomaly_score": peak["ai_probability"],
        "ai_probability": peak["ai_probability"],
        "risk_level": ai_prob_to_risk_level(peak["ai_probability"], peak["nll"]),
        "windows_analyzed": len(windows),
        "invalid_windows": invalid_windows,
        "sample_fps": sample_fps,
        "peak": peak,
        "peak_sec": peak_sec,
        "windows": windows,
        "people": people,
    }
