import { STG_NF_DEC04_1858_WEIGHTS, type StgNfFlowLayerWeights } from '../data/stgNfDec041858Weights';
import type { RiskLevel } from '../data/mockData';

export const STG_NF_MODEL_ID = 'Dec04_1858';
export const STG_NF_SEQ_LEN = 24;
const STG_NF_NUM_JOINTS_18 = 18;
const STG_NF_PRIOR_MU = 3.0;

// COCO-17 [0..16] -> OpenPose-18 mapping from research/STG-NF/dataset.py
const OPENPOSE18_ORDER = [0, 17, 6, 8, 10, 5, 7, 9, 12, 14, 16, 11, 13, 15, 2, 1, 4, 3] as const;

export type ShopliftingSignal =
  | 'concealment'
  | 'shelf_reach'
  | 'look_around'
  | 'crouch'
  | 'abrupt_motion';

export interface WindowKinematics {
  motionIntensity: number;
  torsoTurns: number;
  wristSpeed: number;
  peakWristSpeed: number;
  reachExtension: number;
  concealmentScore: number;
  headScanScore: number;
  crouchScore: number;
  shopliftingScore: number;
  signals: ShopliftingSignal[];
}

export interface StgNfWindowMetadata {
  person_id: string;
  start_frame: number;
  end_frame: number;
  start_sec: number;
  end_sec: number;
  nll: number;
  ai_probability: number;
  motion_intensity: number;
  torso_turn_count: number;
  wrist_speed: number;
  concealment_score?: number;
  head_scan_score?: number;
  crouch_score?: number;
  signals?: ShopliftingSignal[];
}

export interface PersonAnalysisSummary {
  person_id: string;
  frames_count: number;
  windows_count: number;
  first_sec: number;
  last_sec: number;
  peak_start_sec: number;
  peak_end_sec: number;
  peak_nll: number;
  mean_nll: number;
  peak_ai_pct: number;
  risk_level: RiskLevel;
  is_flagged: boolean;
  torso_turns: number;
  wrist_speed: number;
  signals?: ShopliftingSignal[];
  behavior_mn: string;
  behavior_en: string;
}

/**
 * Converts STG-NF NLL (bits/dim) + shoplifting pose kinematics + per-person baseline NLL spike
 * into a bounded 0..1 AI anomaly likelihood while keeping raw Dec04_1858 `nll` untouched.
 */
export function nllToAiProbability(
  nll: number,
  motionOrKinematics: number | WindowKinematics = 0,
  baselineNll?: number
): number {
  if (!Number.isFinite(nll)) return 0;

  const isObj = typeof motionOrKinematics === 'object' && motionOrKinematics !== null;
  const motionIntensity = isObj ? motionOrKinematics.motionIntensity : motionOrKinematics;
  const shopliftBoost = isObj ? motionOrKinematics.shopliftingScore : 0;
  const nllSpike =
    typeof baselineNll === 'number' && Number.isFinite(baselineNll)
      ? Math.max(0, nll - baselineNll)
      : 0;

  // Dec04_1858 produces ~1.72-2.20 on calm PoseLift/webcam frames.
  // Keep calm/normal posture around 12-34%, and raise sharply only on true multi-cue anomalies + NLL spikes.
  const z =
    (nll - 2.48) * 2.4 -
    0.5 +
    Math.min(1.4, nllSpike * 2.15) +
    Math.min(0.45, motionIntensity * 0.7) +
    Math.min(3.1, shopliftBoost * 2.65);

  const sig = 1 / (1 + Math.exp(-z));
  return Math.max(0.04, Math.min(0.99, Number(sig.toFixed(4))));
}

export function aiProbToRiskLevel(aiProb: number, nll?: number): RiskLevel {
  if (aiProb >= 0.70 || (typeof nll === 'number' && nll >= 2.55)) return 'Өндөр';
  if (aiProb >= 0.52 || (typeof nll === 'number' && nll >= 2.32)) return 'Дунд';
  return 'Бага';
}

/**
 * Convert 24 frames of COCO-17 [x, y, conf] into normalized (2, 24, 18) Float64Array matching
 * `keypoints17_to_coco18` + `normalize_pose(..., vid_res=[856, 480])` from research/STG-NF.
 */
export function preprocessCoco17Window(
  window24: [number, number, number][][],
  vidWidth = 856,
  vidHeight = 480
): Float64Array {
  if (window24.length !== STG_NF_SEQ_LEN) {
    throw new Error(`Expected ${STG_NF_SEQ_LEN} frames, got ${window24.length}`);
  }

  // Detect whether input is already [0..1] normalized or pixel coordinates
  let maxCoord = 0;
  for (let t = 0; t < STG_NF_SEQ_LEN; t++) {
    const f = window24[t];
    if (!f || f.length !== 17) throw new Error('Each frame needs 17 COCO keypoints');
    for (let j = 0; j < 17; j++) {
      const kp = f[j];
      if (!kp || !Number.isFinite(kp[0]) || !Number.isFinite(kp[1]) || !Number.isFinite(kp[2])) {
        throw new Error('Non-finite keypoints');
      }
      if (kp[2] < 0 || kp[2] > 1.001) {
        throw new Error('Keypoint confidence must be in [0, 1]');
      }
      if (Math.abs(kp[0]) > maxCoord) maxCoord = Math.abs(kp[0]);
      if (Math.abs(kp[1]) > maxCoord) maxCoord = Math.abs(kp[1]);
    }
  }

  const isNormalized01 = maxCoord <= 2.0;
  const aspectScale = isNormalized01 && vidWidth > 0 && vidHeight > 0
    ? (vidWidth / vidHeight) / (856 / 480)
    : 1.0;

  const xs = new Float64Array(STG_NF_SEQ_LEN * STG_NF_NUM_JOINTS_18);
  const ys = new Float64Array(STG_NF_SEQ_LEN * STG_NF_NUM_JOINTS_18);

  let sumX = 0;
  let sumY = 0;
  const totalPts = STG_NF_SEQ_LEN * STG_NF_NUM_JOINTS_18;

  for (let t = 0; t < STG_NF_SEQ_LEN; t++) {
    const f = window24[t];
    const neckX = 0.5 * (f[5][0] + f[6][0]);
    const neckY = 0.5 * (f[5][1] + f[6][1]);

    for (let v = 0; v < STG_NF_NUM_JOINTS_18; v++) {
      const srcIdx = OPENPOSE18_ORDER[v];
      const rawX = srcIdx === 17 ? neckX : f[srcIdx][0];
      const rawY = srcIdx === 17 ? neckY : f[srcIdx][1];

      const nx = isNormalized01 ? rawX * aspectScale : rawX / 856.0;
      const ny = isNormalized01 ? rawY : rawY / 480.0;

      const idx = t * STG_NF_NUM_JOINTS_18 + v;
      xs[idx] = nx;
      ys[idx] = ny;
      sumX += nx;
      sumY += ny;
    }
  }

  const meanX = sumX / totalPts;
  const meanY = sumY / totalPts;

  let varY = 0;
  for (let i = 0; i < totalPts; i++) {
    const dy = ys[i] - meanY;
    varY += dy * dy;
  }
  const stdY = Math.sqrt(varY / totalPts);
  if (!(stdY > 1e-6) || !Number.isFinite(stdY)) {
    throw new Error('Degenerate pose: zero vertical variation');
  }

  const out = new Float64Array(2 * totalPts);
  for (let i = 0; i < totalPts; i++) {
    out[i] = (xs[i] - meanX) / stdY;
    out[totalPts + i] = (ys[i] - meanY) / stdY;
  }
  return out;
}

const EPS_BN = 1e-5;
const LN_2PI = Math.log(2.0 * Math.PI);
const LN_2 = Math.log(2.0);
const T = STG_NF_SEQ_LEN; // 24
const V = STG_NF_NUM_JOINTS_18; // 18
const TV = T * V; // 432

function applyBn2d(
  src: Float64Array,
  dst: Float64Array,
  cCount: number,
  w: number[],
  b: number[],
  mean: number[],
  variance: number[]
) {
  for (let c = 0; c < cCount; c++) {
    const scale = w[c] / Math.sqrt(variance[c] + EPS_BN);
    const m = mean[c];
    const bias = b[c];
    const off = c * TV;
    for (let i = 0; i < TV; i++) {
      dst[off + i] = (src[off + i] - m) * scale + bias;
    }
  }
}

/**
 * Exact pure-TypeScript forward inference matching `STG_NF.normal_flow` in `Dec04_1858__checkpoint.pth.tar`.
 */
export function scoreStgNfPreprocessed(xNormalized: Float64Array): number {
  let z0 = new Float64Array(TV);
  let z1 = new Float64Array(TV);
  z0.set(xNormalized.subarray(0, TV));
  z1.set(xNormalized.subarray(TV, 2 * TV));

  let logdet = 0.0;

  // Reusable scratch buffers (zero GC churn across sliding windows)
  const gcnOut = new Float64Array(2 * TV);
  const tcn0Out = new Float64Array(2 * TV);
  const tcn2Out = new Float64Array(2 * TV);
  const tcn3Out = new Float64Array(2 * TV);
  const resTmp = new Float64Array(2 * TV);
  const resOut = new Float64Array(2 * TV);

  for (let layerIdx = 0; layerIdx < STG_NF_DEC04_1858_WEIGHTS.length; layerIdx++) {
    const lw: StgNfFlowLayerWeights = STG_NF_DEC04_1858_WEIGHTS[layerIdx];

    // 1. ActNorm2d (per channel)
    const exp0 = Math.exp(lw.actnormLogs[0]);
    const exp1 = Math.exp(lw.actnormLogs[1]);
    const ab0 = lw.actnormBias[0];
    const ab1 = lw.actnormBias[1];
    for (let i = 0; i < TV; i++) {
      z0[i] = (z0[i] + ab0) * exp0;
      z1[i] = (z1[i] + ab1) * exp1;
    }
    logdet += (lw.actnormLogs[0] + lw.actnormLogs[1]) * TV;

    // 2. Permute2d (reverse channel order for 2 channels -> swap z0 & z1)
    const tmp = z0;
    z0 = z1;
    z1 = tmp;

    // 3. Affine coupling: split x1 = z0, x2 = z1 (each 1x24x18)
    // 3a. Residual branch (present for layerIdx >= 1)
    if (layerIdx > 0 && lw.res0W && lw.res0B && lw.res1W && lw.res1B && lw.res1Mean && lw.res1Var) {
      for (let c = 0; c < 2; c++) {
        const rw = lw.res0W[c];
        const rb = lw.res0B[c];
        const off = c * TV;
        for (let i = 0; i < TV; i++) {
          resTmp[off + i] = rw * z0[i] + rb;
        }
      }
      applyBn2d(resTmp, resOut, 2, lw.res1W, lw.res1B, lw.res1Mean, lw.res1Var);
    } else {
      resOut.fill(0);
    }

    // 3b. GCN: uniform A_mean (1/18 over vertices) + Conv2d(1 -> 2, 1x1)
    const gw0 = lw.gcnWeight[0];
    const gb0 = lw.gcnBias[0];
    const gw1 = lw.gcnWeight[1];
    const gb1 = lw.gcnBias[1];

    for (let t = 0; t < T; t++) {
      let s0 = 0.0;
      let s1 = 0.0;
      const tOff = t * V;
      for (let v = 0; v < V; v++) {
        const val = z0[tOff + v];
        s0 += gw0 * val + gb0;
        s1 += gw1 * val + gb1;
      }
      const m0 = s0 / V;
      const m1 = s1 / V;
      for (let v = 0; v < V; v++) {
        gcnOut[tOff + v] = m0;
        gcnOut[TV + tOff + v] = m1;
      }
    }

    // 3c. TCN block: BN -> ReLU -> Conv2d(2 -> 2, k=(13,1), pad=(6,0)) -> BN
    applyBn2d(gcnOut, tcn0Out, 2, lw.tcn0W, lw.tcn0B, lw.tcn0Mean, lw.tcn0Var);
    for (let i = 0; i < 2 * TV; i++) {
      if (tcn0Out[i] < 0) tcn0Out[i] = 0;
    }

    // tcn2: temporal conv kernel size 13, pad 6 (2 out * 2 in * 13 weights = 52)
    const tcn2W = lw.tcn2W;
    const tcn2B = lw.tcn2B;
    for (let oc = 0; oc < 2; oc++) {
      const ocOff = oc * TV;
      const bias = tcn2B[oc];
      for (let t = 0; t < T; t++) {
        const tvBase = ocOff + t * V;
        for (let v = 0; v < V; v++) {
          let acc = bias;
          for (let ic = 0; ic < 2; ic++) {
            const icOff = ic * TV;
            const wBase = (oc * 2 + ic) * 13;
            for (let k = 0; k < 13; k++) {
              const tt = t + k - 6;
              if (tt >= 0 && tt < T) {
                acc += tcn2W[wBase + k] * tcn0Out[icOff + tt * V + v];
              }
            }
          }
          tcn2Out[tvBase + v] = acc;
        }
      }
    }

    applyBn2d(tcn2Out, tcn3Out, 2, lw.tcn3W, lw.tcn3B, lw.tcn3Mean, lw.tcn3Var);

    // Final ReLU(tcn3 + res) -> split shift = h[0], scale = sigmoid(h[1] + 2) + 1e-6
    for (let i = 0; i < TV; i++) {
      const shiftVal = tcn3Out[i] + resOut[i];
      const shift = shiftVal > 0 ? shiftVal : 0;

      const scaleLogitVal = tcn3Out[TV + i] + resOut[TV + i];
      const scaleLogit = scaleLogitVal > 0 ? scaleLogitVal : 0;
      const scale = 1.0 / (1.0 + Math.exp(-(scaleLogit + 2.0))) + 1e-6;

      z1[i] = (z1[i] + shift) * scale;
      logdet += Math.log(scale);
    }
  }

  // Standard Gaussian prior with mean R = 3.0, logs = 0.0
  let logLikelihood = 0.0;
  for (let i = 0; i < TV; i++) {
    const d0 = z0[i] - STG_NF_PRIOR_MU;
    const d1 = z1[i] - STG_NF_PRIOR_MU;
    logLikelihood += -0.5 * (d0 * d0 + LN_2PI) + -0.5 * (d1 * d1 + LN_2PI);
  }

  return -(logdet + logLikelihood) / (LN_2 * 2 * TV);
}

export function computeWindowKinematics(
  window24: [number, number, number][][]
): WindowKinematics {
  let torsoTurns = 0;
  let prevDir = 0;
  let totalWristDist = 0;
  let totalBodyDist = 0;
  let validSteps = 0;

  const stepWristSpeeds: number[] = [];
  const lTorsoDists: { t: number; dist: number; hipDist: number }[] = [];
  const rTorsoDists: { t: number; dist: number; hipDist: number }[] = [];
  const torsoHeights: number[] = [];
  const shoulderYs: number[] = [];
  const noseOffsets: number[] = [];

  let prevNoseOffsetSign = 0;
  let headScans = 0;
  let elevatedReachFrames = 0;

  for (let t = 0; t < window24.length; t++) {
    const f = window24[t];
    const nose = f[0];
    const ls = f[5];
    const rs = f[6];
    const lw = f[9];
    const rw = f[10];
    const lh = f[11];
    const rh = f[12];

    const hasShoulders = ls[2] > 0.28 && rs[2] > 0.28;
    const hasHips = lh[2] > 0.28 && rh[2] > 0.28;

    const shoCx = hasShoulders ? 0.5 * (ls[0] + rs[0]) : nose[0];
    const shoCy = hasShoulders ? 0.5 * (ls[1] + rs[1]) : nose[1] + 0.08;
    const shoulderW = hasShoulders ? Math.hypot(rs[0] - ls[0], rs[1] - ls[1]) : 0.1;
    const hipCx = hasHips ? 0.5 * (lh[0] + rh[0]) : shoCx;
    const hipCy = hasHips ? 0.5 * (lh[1] + rh[1]) : shoCy + Math.max(0.22, shoulderW * 1.35);

    const torsoH = Math.abs(hipCy - shoCy);
    if (hasShoulders && hasHips && torsoH > 0.03) {
      torsoHeights.push(torsoH);
    }
    if (hasShoulders) {
      shoulderYs.push(shoCy);
    }

    // Body reference scale resists side-view shoulder foreshortening
    const bodyRef = Math.max(0.05, shoulderW, torsoH * 0.65);

    const dir = rs[0] - ls[0];
    if (hasShoulders && shoulderW > 0.04) {
      if (t > 0 && ((prevDir > 0.035 && dir < -0.035) || (prevDir < -0.035 && dir > 0.035))) {
        torsoTurns += 1;
      }
      if (Math.abs(dir) > 0.03) {
        prevDir = dir;
      }
    }

    // Head scanning (pronounced looking left & right)
    if (nose[2] > 0.28 && hasShoulders) {
      const nOff = (nose[0] - shoCx) / bodyRef;
      noseOffsets.push(nOff);
      const sign = nOff > 0.22 ? 1 : nOff < -0.22 ? -1 : 0;
      if (sign !== 0) {
        if (prevNoseOffsetSign !== 0 && sign !== prevNoseOffsetSign) {
          headScans += 1;
        }
        prevNoseOffsetSign = sign;
      }
    }

    // Waist / jacket pocket / chest torso target point
    const torsoCx = shoCx * 0.45 + hipCx * 0.55;
    const torsoCy = shoCy * 0.42 + hipCy * 0.58;

    if (lw[2] > 0.28) {
      const dTorso = Math.hypot(lw[0] - torsoCx, lw[1] - torsoCy) / bodyRef;
      const dHip = Math.hypot(lw[0] - hipCx, lw[1] - hipCy) / bodyRef;
      lTorsoDists.push({ t, dist: dTorso, hipDist: dHip });
      if (dTorso > 1.32 || lw[1] < shoCy - 0.02) {
        elevatedReachFrames += 1;
      }
    }
    if (rw[2] > 0.28) {
      const dTorso = Math.hypot(rw[0] - torsoCx, rw[1] - torsoCy) / bodyRef;
      const dHip = Math.hypot(rw[0] - hipCx, rw[1] - hipCy) / bodyRef;
      rTorsoDists.push({ t, dist: dTorso, hipDist: dHip });
      if (dTorso > 1.32 || rw[1] < shoCy - 0.02) {
        elevatedReachFrames += 1;
      }
    }

    if (t > 0) {
      const prev = window24[t - 1];
      const lwDist = Math.hypot(lw[0] - prev[9][0], lw[1] - prev[9][1]);
      const rwDist = Math.hypot(rw[0] - prev[10][0], rw[1] - prev[10][1]);
      let stepW = 0;
      if (lw[2] > 0.28 && prev[9][2] > 0.28) {
        stepW = Math.max(stepW, lwDist / bodyRef);
      }
      if (rw[2] > 0.28 && prev[10][2] > 0.28) {
        stepW = Math.max(stepW, rwDist / bodyRef);
      }
      if (stepW > 0) {
        totalWristDist += stepW;
        stepWristSpeeds.push(stepW);
        validSteps += 1;
      }

      const pHipCx = 0.5 * (prev[11][0] + prev[12][0]);
      const pHipCy = 0.5 * (prev[11][1] + prev[12][1]);
      if (hasHips && prev[11][2] > 0.28 && prev[12][2] > 0.28) {
        totalBodyDist += Math.hypot(hipCx - pHipCx, hipCy - pHipCy) / bodyRef;
      }
    }
  }

  const wristSpeed = validSteps > 0 ? totalWristDist / validSteps : 0;
  let peakWristSpeed = wristSpeed;
  if (stepWristSpeeds.length >= 3) {
    for (let i = 0; i <= stepWristSpeeds.length - 3; i++) {
      const avg3 = (stepWristSpeeds[i] + stepWristSpeeds[i + 1] + stepWristSpeeds[i + 2]) / 3;
      if (avg3 > peakWristSpeed) peakWristSpeed = avg3;
    }
  } else if (stepWristSpeeds.length > 0) {
    peakWristSpeed = Math.max(...stepWristSpeeds);
  }

  const evalArmConcealment = (pts: { t: number; dist: number; hipDist: number }[]) => {
    if (pts.length < 6) return { reach: 0, conceal: 0 };
    const maxReach = Math.max(...pts.map((p) => p.dist));
    const minTuck = Math.min(...pts.map((p) => p.dist));
    const swingDelta = maxReach - minTuck;
    // Require genuine outward reach (dist >= 1.20) followed by deliberate retraction toward torso/pocket (drop >= 0.58)
    let orderedConceal = 0;
    for (let i = 0; i < pts.length; i++) {
      if (pts[i].dist >= 1.2) {
        let tuckHoldCount = 0;
        let maxDrop = 0;
        for (let j = i + 1; j < pts.length; j++) {
          const dropTorso = pts[i].dist - pts[j].dist;
          const dropHip = pts[i].hipDist - pts[j].hipDist;
          const bestDrop = Math.max(dropTorso, dropHip);
          if ((pts[j].dist <= 0.68 || pts[j].hipDist <= 0.58) && bestDrop >= 0.58) {
            tuckHoldCount += 1;
            maxDrop = Math.max(maxDrop, bestDrop);
          }
        }
        if (tuckHoldCount >= 2 && maxDrop >= 0.58) {
          orderedConceal = Math.max(orderedConceal, (maxDrop - 0.38) * 1.15);
        }
      }
    }
    const swingSignal = maxReach >= 1.2 && swingDelta > 0.72 ? (swingDelta - 0.58) * 0.65 : 0;
    const rawConceal = Math.max(orderedConceal, swingSignal);
    return {
      reach: maxReach,
      conceal: Math.min(1, Math.max(0, rawConceal)),
    };
  };

  const leftArm = evalArmConcealment(lTorsoDists);
  const rightArm = evalArmConcealment(rTorsoDists);
  const reachExtension = Math.max(leftArm.reach, rightArm.reach);
  const concealmentScore = Math.min(1, Math.max(leftArm.conceal, rightArm.conceal));

  const noseSpan =
    noseOffsets.length >= 6 ? Math.max(...noseOffsets) - Math.min(...noseOffsets) : 0;
  const effectiveScans = headScans >= 2 || (headScans >= 1 && torsoTurns >= 1) ? headScans : 0;
  const headScanScore = Math.min(
    1,
    effectiveScans * 0.35 + (noseSpan > 0.55 ? (noseSpan - 0.5) * 0.85 : 0) + torsoTurns * 0.25
  );

  let crouchScore = 0;
  if (torsoHeights.length >= 8) {
    const maxH = Math.max(...torsoHeights);
    const minH = Math.min(...torsoHeights);
    if (maxH > 0.06) {
      const compression = (maxH - minH) / maxH;
      if (compression > 0.24) {
        crouchScore = Math.min(1, (compression - 0.22) * 2.2);
      }
    }
  }
  if (shoulderYs.length >= 8) {
    const dropY = Math.max(...shoulderYs) - Math.min(...shoulderYs);
    if (dropY > 0.18) {
      crouchScore = Math.max(crouchScore, Math.min(1, (dropY - 0.16) * 2.4));
    }
  }

  const bodySpeed = totalBodyDist / Math.max(1, window24.length - 1);
  const motionIntensity = Number(
    (wristSpeed * 0.5 + peakWristSpeed * 0.3 + bodySpeed * 0.2 + torsoTurns * 0.12).toFixed(4)
  );

  const reachSignal = reachExtension > 1.25 || elevatedReachFrames >= 6 ? 0.38 : 0;
  const burstSignal = peakWristSpeed > 0.28 ? Math.min(0.65, (peakWristSpeed - 0.24) * 1.65) : 0;
  const shopliftingScore = Number(
    Math.min(
      1.35,
      concealmentScore * 0.85 +
        headScanScore * 0.45 +
        crouchScore * 0.42 +
        reachSignal * 0.42 +
        burstSignal * 0.45
    ).toFixed(4)
  );

  const signals: ShopliftingSignal[] = [];
  if (concealmentScore >= 0.4) signals.push('concealment');
  if (reachExtension >= 1.25 || elevatedReachFrames >= 6) signals.push('shelf_reach');
  if (headScanScore >= 0.38 || torsoTurns >= 1) signals.push('look_around');
  if (crouchScore >= 0.28) signals.push('crouch');
  if (peakWristSpeed >= 0.28 || wristSpeed >= 0.2) signals.push('abrupt_motion');

  return {
    motionIntensity,
    torsoTurns,
    wristSpeed: Number(wristSpeed.toFixed(4)),
    peakWristSpeed: Number(peakWristSpeed.toFixed(4)),
    reachExtension: Number(reachExtension.toFixed(3)),
    concealmentScore: Number(concealmentScore.toFixed(3)),
    headScanScore: Number(headScanScore.toFixed(3)),
    crouchScore: Number(crouchScore.toFixed(3)),
    shopliftingScore,
    signals,
  };
}

export function buildPersonBehaviorText(
  personId: string,
  peakAiPct: number,
  torsoTurns: number,
  wristSpeed: number,
  peakStartSec: number,
  peakEndSec: number,
  signals: ShopliftingSignal[] = []
): { mn: string; en: string } {
  const timeLabel = `${peakStartSec.toFixed(1)}–${peakEndSec.toFixed(1)}`;
  const cueMn: string[] = [];
  const cueEn: string[] = [];

  if (signals.includes('concealment')) {
    cueMn.push('бараа руу сунгаж бие/халаас орчимд нуух чиглэлтэй гарын шилжилт');
    cueEn.push('reach-to-conceal wrist trajectory near torso/pocket');
  }
  if (signals.includes('shelf_reach') && !signals.includes('concealment')) {
    cueMn.push('тавиур руу сунжсан гарын өргөтгөл');
    cueEn.push('extended arm reach toward display');
  }
  if (signals.includes('look_around')) {
    cueMn.push('эргэн тойрноо ажиглан эргэх хөдөлгөөн');
    cueEn.push('vigilant torso/head look-around');
  }
  if (signals.includes('crouch')) {
    cueMn.push('доош бөхийх/нуугдах байрлалын өөрчлөлт');
    cueEn.push('low-shelf crouch/lean compression');
  }
  if (signals.includes('abrupt_motion')) {
    cueMn.push(`огцом гарын хурд (${wristSpeed.toFixed(2)}x)`);
    cueEn.push(`abrupt wrist velocity (${wristSpeed.toFixed(2)}x)`);
  }

  if (peakAiPct >= 70) {
    const cuesTextMn =
      cueMn.length > 0
        ? cueMn.join(', ')
        : `их бие ${torsoTurns} удаа эргэж, гарын хөдөлгөөн (${wristSpeed.toFixed(2)}x) огцом өөрчлөгдсөн`;
    const cuesTextEn =
      cueEn.length > 0
        ? cueEn.join(', ')
        : `torso rotated ${torsoTurns}x with abrupt wrist motion (${wristSpeed.toFixed(2)}x)`;
    return {
      mn: `${timeLabel} сек орчимд сэжигтэй үйлдэл илэрлээ: ${cuesTextMn}. Бичлэгийг шалгана уу.`,
      en: `Suspicious pattern at ${timeLabel}s: ${cuesTextEn}. Manual review recommended.`,
    };
  }
  if (peakAiPct >= 45) {
    const cuesTextMn =
      cueMn.length > 0
        ? cueMn.join(', ')
        : `дунд зэргийн хөдөлгөөний өөрчлөлт (${torsoTurns} эргэлт, гарын шилжилт ${wristSpeed.toFixed(2)}x)`;
    const cuesTextEn =
      cueEn.length > 0
        ? cueEn.join(', ')
        : `moderate posture shifts (${torsoTurns} turns, wrist motion ${wristSpeed.toFixed(2)}x)`;
    return {
      mn: `${timeLabel} сек орчимд анхаарал татах хөдөлгөөн (${cuesTextMn}) ажиглагдсан.`,
      en: `Moderate suspicious posture around ${timeLabel}s (${cuesTextEn}).`,
    };
  }
  return {
    mn: `${personId}-ийн хөдөлгөөн ${timeLabel} сек хугацаанд тогтвортой, хэвийн зорчилтын траекторитай байна.`,
    en: `Subject ${personId} shows steady, normal walking/browsing posture across ${timeLabel}s.`,
  };
}
