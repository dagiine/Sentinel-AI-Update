import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-webgl';
import '@tensorflow/tfjs-converter';
import * as poseDetection from '@tensorflow-models/pose-detection';
import {
  aiProbToRiskLevel,
  buildPersonBehaviorText,
  computeWindowKinematics,
  nllToAiProbability,
  preprocessCoco17Window,
  scoreStgNfPreprocessed,
  STG_NF_MODEL_ID,
  STG_NF_SEQ_LEN,
  type PersonAnalysisSummary,
  type StgNfWindowMetadata,
} from './stgNfEngine';

const MOVENET_MULTIPOSE_LOCAL_URL = '/models/movenet-multipose/model.json';

const COCO17_SKELETON_BONES: readonly [number, number][] = [
  [0, 1],
  [0, 2],
  [1, 3],
  [2, 4],
  [5, 6],
  [5, 7],
  [7, 9],
  [6, 8],
  [8, 10],
  [5, 11],
  [6, 12],
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
];

export interface TrackedPoseFrame {
  person_id: string;
  raw_id: number;
  score: number;
  // 17 COCO keypoints normalized to [0..1] image width/height: [nx, ny, conf]
  keypoints: [number, number, number][];
}

export interface TimelineChartPoint {
  sec: number;
  nll: number;
  ai_pct: number;
  person_id: string;
}

export interface BrowserVideoAnalysisResult {
  model_source: 'Dec04_1858';
  pose_source: string;
  tracker: string;
  score_type: 'nll_bits_per_dimension';
  anomaly_score: number;
  ai_probability: number;
  calibrated: true;
  review_threshold: number;
  windows_analyzed: number;
  invalid_windows: number;
  sampled_frames: number;
  pose_frames: number;
  sample_fps: number;
  duration_sec: number;
  video_width: number;
  video_height: number;
  peak: StgNfWindowMetadata;
  peak_sec: number;
  peak_window_start_sec: number;
  peak_window_end_sec: number;
  windows: StgNfWindowMetadata[];
  review_candidates: StgNfWindowMetadata[];
  people: PersonAnalysisSummary[];
  timeline: TimelineChartPoint[];
  // Keyed by sampled frame index (0 .. sampled_frames - 1)
  frame_poses: Record<number, TrackedPoseFrame[]>;
}

let tfInitPromise: Promise<void> | null = null;
let sharedLiveDetectorPromise: Promise<poseDetection.PoseDetector> | null = null;

async function ensureTfReady(): Promise<void> {
  if (!tfInitPromise) {
    tfInitPromise = (async () => {
      try {
        await tf.setBackend('webgl');
      } catch {
        // fallback handled by tf.ready()
      }
      await tf.ready();
    })();
  }
  return tfInitPromise;
}

async function createMultiPoseDetector(maxDimension = 384): Promise<poseDetection.PoseDetector> {
  await ensureTfReady();
  return poseDetection.createDetector(poseDetection.SupportedModels.MoveNet, {
    modelType: poseDetection.movenet.modelType.MULTIPOSE_LIGHTNING,
    enableTracking: true,
    trackerType: poseDetection.TrackerType.BoundingBox,
    minPoseScore: 0.15,
    multiPoseMaxDimension: maxDimension,
    modelUrl: MOVENET_MULTIPOSE_LOCAL_URL,
  });
}

async function getSharedLiveDetector(): Promise<poseDetection.PoseDetector> {
  if (!sharedLiveDetectorPromise) {
    sharedLiveDetectorPromise = createMultiPoseDetector(320).catch((err) => {
      sharedLiveDetectorPromise = null;
      throw err;
    });
  }
  return sharedLiveDetectorPromise;
}

function normalizeEstimatedPoses(
  poses: poseDetection.Pose[],
  srcWidth: number,
  srcHeight: number,
  idMap?: Map<number, string>,
  nextCounter?: { value: number }
): TrackedPoseFrame[] {
  const w = Math.max(1, srcWidth);
  const h = Math.max(1, srcHeight);
  const out: TrackedPoseFrame[] = [];

  for (let i = 0; i < poses.length; i++) {
    const p = poses[i];
    if (!p.keypoints || p.keypoints.length < 17) continue;
    const rawId = typeof p.id === 'number' ? p.id : i + 1;

    let personLabel: string;
    if (idMap && nextCounter) {
      let existing = idMap.get(rawId);
      if (!existing) {
        existing = `ID ${String(nextCounter.value).padStart(2, '0')}`;
        nextCounter.value += 1;
        idMap.set(rawId, existing);
      }
      personLabel = existing;
    } else {
      personLabel = `ID ${String(rawId).padStart(2, '0')}`;
    }

    const kps: [number, number, number][] = [];
    let validCount = 0;
    for (let j = 0; j < 17; j++) {
      const kp = p.keypoints[j];
      const nx = Math.max(0, Math.min(1, kp.x / w));
      const ny = Math.max(0, Math.min(1, kp.y / h));
      const conf = Math.max(0, Math.min(1, kp.score ?? 0));
      if (conf >= 0.18) validCount += 1;
      kps.push([Number(nx.toFixed(4)), Number(ny.toFixed(4)), Number(conf.toFixed(3))]);
    }
    if (validCount < 5) continue;

    out.push({
      person_id: personLabel,
      raw_id: rawId,
      score: Number((p.score ?? 0.5).toFixed(3)),
      keypoints: kps,
    });
  }

  return out;
}

export async function estimateLiveImageOrVideoPoses(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcWidth: number,
  srcHeight: number,
  timestampMs?: number
): Promise<TrackedPoseFrame[]> {
  const detector = await getSharedLiveDetector();
  const ts =
    typeof timestampMs === 'number'
      ? timestampMs
      : source instanceof HTMLVideoElement
        ? undefined
        : Math.round(performance.now());
  const poses = await detector.estimatePoses(source, { maxPoses: 6, flipHorizontal: false }, ts);
  return normalizeEstimatedPoses(poses, srcWidth, srcHeight);
}

export function drawTrackedPosesOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  poses: TrackedPoseFrame[],
  options?: {
    flaggedPersonIds?: Set<string>;
    selectedPersonId?: string | null;
    showCoordinates?: boolean;
    compact?: boolean;
    personAiPctMap?: Record<string, number>;
  }
) {
  ctx.clearRect(0, 0, width, height);
  if (!poses.length) return;

  const showCoords = options?.showCoordinates ?? true;
  const compact = options?.compact ?? false;

  poses.forEach((pose) => {
    const isFlagged = options?.flaggedPersonIds?.has(pose.person_id) ?? false;
    const isSelected = options?.selectedPersonId === pose.person_id;

    const pts = pose.keypoints.map(([nx, ny, conf]) => ({
      x: nx * width,
      y: ny * height,
      nx,
      ny,
      conf,
    }));

    const valid = pts.filter((pt) => pt.conf >= 0.16);
    if (valid.length < 4) return;

    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    valid.forEach((pt) => {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    });

    const color = isFlagged ? '#ed5145' : isSelected ? '#ebdb78' : '#a5efd9';
    const boxFill = isFlagged
      ? 'rgba(237, 81, 69, 0.10)'
      : isSelected
        ? 'rgba(235, 219, 120, 0.10)'
        : 'rgba(165, 239, 217, 0.05)';

    const bx = Math.max(6, minX - 14);
    const by = Math.max(20, minY - 16);
    const bw = Math.min(width - bx - 6, Math.max(36, maxX - minX + 28));
    const bh = Math.min(height - by - 6, Math.max(48, maxY - minY + 26));

    ctx.save();
    ctx.fillStyle = boxFill;
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = color;
    ctx.lineWidth = isFlagged || isSelected ? 2 : 1.4;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(bx, by, bw, bh);
    ctx.setLineDash([]);

    // Draw anatomical COCO-17 bones
    ctx.strokeStyle = color;
    ctx.lineWidth = compact ? 1.8 : 2.2;
    ctx.lineCap = 'round';
    COCO17_SKELETON_BONES.forEach(([aIdx, bIdx]) => {
      const pa = pts[aIdx];
      const pb = pts[bIdx];
      if (!pa || !pb || pa.conf < 0.16 || pb.conf < 0.16) return;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    });

    // Nose-to-neck connector
    const nose = pts[0];
    const ls = pts[5];
    const rs = pts[6];
    if (nose.conf >= 0.16 && ls.conf >= 0.16 && rs.conf >= 0.16) {
      ctx.beginPath();
      ctx.moveTo(nose.x, nose.y);
      ctx.lineTo((ls.x + rs.x) * 0.5, (ls.y + rs.y) * 0.5);
      ctx.stroke();
    }

    // Joints
    pts.forEach((pt, idx) => {
      if (pt.conf < 0.16) return;
      const isWrist = idx === 9 || idx === 10;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, idx === 0 ? 4 : isWrist ? 3.8 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = isWrist && isFlagged ? '#ed5145' : '#ffffff';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = color;
      ctx.stroke();
    });

    // Person badge with AI% if available
    const aiPct = options?.personAiPctMap?.[pose.person_id];
    const tag = typeof aiPct === 'number' ? `${pose.person_id} · AI ${aiPct}%` : `${pose.person_id}`;
    ctx.font = compact ? '600 10px "JetBrains Mono", monospace' : '600 11px "JetBrains Mono", monospace';
    const textW = ctx.measureText(tag).width + 10;
    const tagY = Math.max(4, by - 18);
    ctx.fillStyle = isFlagged ? 'rgba(186, 61, 44, 0.92)' : 'rgba(18, 18, 16, 0.86)';
    ctx.fillRect(bx, tagY, textW, 16);
    ctx.fillStyle = isFlagged ? '#ffffff' : color;
    ctx.fillText(tag, bx + 5, tagY + 11.5);

    // Optional joint coordinate callouts on key joints (Nose, L/R Wrists, L/R Hips)
    if (showCoords) {
      const coordJoints: { idx: number; code: string }[] = compact
        ? [
            { idx: 9, code: 'LW' },
            { idx: 10, code: 'RW' },
          ]
        : [
            { idx: 0, code: 'N' },
            { idx: 9, code: 'LW' },
            { idx: 10, code: 'RW' },
            { idx: 11, code: 'LH' },
          ];
      ctx.font = compact ? '500 9px "JetBrains Mono", monospace' : '500 9.5px "JetBrains Mono", monospace';
      coordJoints.forEach(({ idx, code }) => {
        const pt = pts[idx];
        if (!pt || pt.conf < 0.2) return;
        const label = `${code}[${pt.nx.toFixed(2)},${pt.ny.toFixed(2)}]`;
        const lw = ctx.measureText(label).width + 6;
        const lx = Math.min(width - lw - 4, pt.x + 6);
        const ly = Math.max(12, Math.min(height - 6, pt.y - 4));
        ctx.fillStyle = 'rgba(4, 5, 3, 0.72)';
        ctx.fillRect(lx, ly - 9, lw, 11);
        ctx.fillStyle = idx === 9 || idx === 10 ? '#ebdb78' : '#efece6';
        ctx.fillText(label, lx + 3, ly - 1);
      });
    }

    ctx.restore();
  });
}

function seekVideoFrame(video: HTMLVideoElement, timeSec: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const target = Math.max(0, Math.min(Math.max(0, video.duration - 0.02), timeSec));
    if (Math.abs(video.currentTime - target) < 0.008 && video.readyState >= 2) {
      resolve();
      return;
    }
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Failed to decode video frame'));
    };
    const onAbort = () => {
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const cleanup = () => {
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
    };
    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
    video.currentTime = target;
  });
}

export async function analyzeUploadedVideoInBrowser(
  file: Blob,
  onProgress?: (pct: number, stage: string) => void,
  signal?: AbortSignal
): Promise<BrowserVideoAnalysisResult> {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  onProgress?.(5, 'Initializing MoveNet MultiPose + STG-NF...');

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;

  let detector: poseDetection.PoseDetector | null = null;
  try {
    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => resolve();
      const onErr = () => reject(new Error('Видео файлыг тоглуулах / задлах боломжгүй байна (MP4/WebM ашиглана уу).'));
      video.addEventListener('loadedmetadata', onLoaded, { once: true });
      video.addEventListener('error', onErr, { once: true });
    });

    const rawDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    if (rawDuration < 0.8) {
      throw new Error('Видео хэт богино байна (хамгийн багадаа 1 секунд байх шаардлагатай).');
    }
    const maxSec = Math.min(rawDuration, 60);
    const sampleFps =
      maxSec < 2.2
        ? Math.min(24, Math.max(15, Math.ceil(26 / maxSec)))
        : maxSec <= 45
          ? 15
          : 12;
    const totalSamples = Math.max(STG_NF_SEQ_LEN, Math.min(720, Math.floor(maxSec * sampleFps)));

    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 360;
    const scale = Math.min(1, 640 / Math.max(vw, vh));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(160, Math.round(vw * scale));
    canvas.height = Math.max(120, Math.round(vh * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: false });
    if (!ctx) throw new Error('Canvas context unavailable');

    detector = await createMultiPoseDetector(384);

    const idMap = new Map<number, string>();
    const nextCounter = { value: 1 };
    const framePoses: Record<number, TrackedPoseFrame[]> = {};
    const personTrackFrames = new Map<string, Map<number, [number, number, number][]>>();
    let poseFrames = 0;

    for (let fIdx = 0; fIdx < totalSamples; fIdx++) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const tSec = Math.min(rawDuration - 0.02, fIdx / sampleFps);
      await seekVideoFrame(video, tSec, signal);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const timestampMs = Math.round(tSec * 1000);
      const estimated = await detector.estimatePoses(
        canvas,
        { maxPoses: 6, flipHorizontal: false },
        timestampMs
      );
      const tracked = normalizeEstimatedPoses(estimated, canvas.width, canvas.height, idMap, nextCounter);
      if (tracked.length > 0) {
        poseFrames += 1;
        framePoses[fIdx] = tracked;
        for (const p of tracked) {
          let map = personTrackFrames.get(p.person_id);
          if (!map) {
            map = new Map();
            personTrackFrames.set(p.person_id, map);
          }
          map.set(fIdx, p.keypoints);
        }
      }

      if (fIdx % 4 === 0 || fIdx === totalSamples - 1) {
        const pct = 10 + Math.round(((fIdx + 1) / totalSamples) * 72);
        onProgress?.(pct, `Pose extraction (${fIdx + 1}/${totalSamples})`);
      }
    }

    onProgress?.(86, 'Running Dec04_1858 STG-NF scoring...');

    const windows: StgNfWindowMetadata[] = [];
    let invalidWindows = 0;
    const stride = totalSamples < 48 ? 2 : 4;

    for (const [personId, fMap] of personTrackFrames.entries()) {
      const indices = Array.from(fMap.keys()).sort((a, b) => a - b);
      if (indices.length < 10) continue;

      // Build interpolated timeline filling brief 1-4 frame occlusion gaps
      const dense = new Map<number, [number, number, number][]>(fMap);
      for (let i = 0; i < indices.length - 1; i++) {
        const a = indices[i];
        const b = indices[i + 1];
        const gap = b - a;
        if (gap > 1 && gap <= 4) {
          const ka = fMap.get(a)!;
          const kb = fMap.get(b)!;
          for (let step = 1; step < gap; step++) {
            const alpha = step / gap;
            const interp: [number, number, number][] = ka.map((ja, j) => [
              Number((ja[0] + (kb[j][0] - ja[0]) * alpha).toFixed(4)),
              Number((ja[1] + (kb[j][1] - ja[1]) * alpha).toFixed(4)),
              Number(Math.min(ja[2], kb[j][2]).toFixed(3)),
            ]);
            dense.set(a + step, interp);
          }
        }
      }

      const denseSorted = Array.from(dense.entries()).sort((a, b) => a[0] - b[0]);

      // Group into consecutive segments
      const segments: { startIdx: number; frames: [number, number, number][][] }[] = [];
      let curFrames: [number, number, number][][] = [];
      let curStart = denseSorted[0][0];
      let prevIdx = denseSorted[0][0] - 1;

      for (const [fIdx, kps] of denseSorted) {
        if (fIdx !== prevIdx + 1 && curFrames.length > 0) {
          segments.push({ startIdx: curStart, frames: curFrames });
          curFrames = [];
          curStart = fIdx;
        }
        curFrames.push(kps);
        prevIdx = fIdx;
      }
      if (curFrames.length > 0) segments.push({ startIdx: curStart, frames: curFrames });

      const rawPersonWindows: {
        startFrame: number;
        endFrame: number;
        nll: number;
        kin: ReturnType<typeof computeWindowKinematics>;
      }[] = [];

      for (const seg of segments) {
        let seqFrames = seg.frames;
        // Edge-pad very short real continuous detections (10..23 frames) so short clips work smoothly
        if (seqFrames.length >= 10 && seqFrames.length < STG_NF_SEQ_LEN) {
          const padded = [...seqFrames];
          const last = seqFrames[seqFrames.length - 1];
          while (padded.length < STG_NF_SEQ_LEN) padded.push(last);
          seqFrames = padded;
        }
        if (seqFrames.length < STG_NF_SEQ_LEN) continue;

        for (let offset = 0; offset <= seqFrames.length - STG_NF_SEQ_LEN; offset += stride) {
          const win24 = seqFrames.slice(offset, offset + STG_NF_SEQ_LEN);
          const startFrame = seg.startIdx + offset;
          const endFrame = startFrame + STG_NF_SEQ_LEN - 1;
          try {
            const prep = preprocessCoco17Window(win24, vw, vh);
            const nll = scoreStgNfPreprocessed(prep);
            if (!Number.isFinite(nll)) {
              invalidWindows += 1;
              continue;
            }
            const kin = computeWindowKinematics(win24);
            rawPersonWindows.push({ startFrame, endFrame, nll, kin });
          } catch {
            invalidWindows += 1;
          }
        }
      }

      if (rawPersonWindows.length > 0) {
        const sortedNlls = rawPersonWindows.map((w) => w.nll).sort((a, b) => a - b);
        const baselineNll =
          rawPersonWindows.length >= 3
            ? sortedNlls[Math.floor(sortedNlls.length * 0.25)]
            : undefined;

        for (const rw of rawPersonWindows) {
          const aiProb = nllToAiProbability(rw.nll, rw.kin, baselineNll);
          windows.push({
            person_id: personId,
            start_frame: rw.startFrame,
            end_frame: rw.endFrame,
            start_sec: Number((rw.startFrame / sampleFps).toFixed(2)),
            end_sec: Number(Math.min(maxSec, (rw.endFrame + 1) / sampleFps).toFixed(2)),
            nll: Number(rw.nll.toFixed(4)),
            ai_probability: aiProb,
            motion_intensity: rw.kin.motionIntensity,
            torso_turn_count: rw.kin.torsoTurns,
            wrist_speed: rw.kin.wristSpeed,
            concealment_score: rw.kin.concealmentScore,
            head_scan_score: rw.kin.headScanScore,
            crouch_score: rw.kin.crouchScore,
            signals: rw.kin.signals,
          });
        }
      }
    }

    if (windows.length === 0) {
      throw new Error(
        `24 кадраас дээш тасралтгүй хүний дүрс олдсонгүй (${totalSamples} кадр, ${poseFrames} хүнтэй кадр). Бүтэн бие харагдах тод бичлэг сонгоно уу.`
      );
    }

    windows.sort((a, b) => a.start_sec - b.start_sec);

    const peak = windows.reduce((best, cur) =>
      cur.ai_probability > best.ai_probability ||
      (cur.ai_probability === best.ai_probability && cur.nll > best.nll)
        ? cur
        : best
    );

    const peakSec = Number(((peak.start_sec + peak.end_sec) * 0.5).toFixed(2));
    const peakWinStartSec = Number(Math.max(0, peakSec - 5).toFixed(2));
    const peakWinEndSec = Number(Math.min(maxSec, peakSec + 5).toFixed(2));
    const reviewThreshold = 2.15;
    const reviewCandidates = windows.filter((w) => w.nll >= reviewThreshold || w.ai_probability >= 0.58);

    // Per-person summaries sorted by peak risk
    const byPerson = new Map<string, StgNfWindowMetadata[]>();
    windows.forEach((w) => {
      const list = byPerson.get(w.person_id) || [];
      list.push(w);
      byPerson.set(w.person_id, list);
    });

    const people: PersonAnalysisSummary[] = Array.from(byPerson.entries())
      .map(([pid, pWins]) => {
        const pPeak = pWins.reduce((b, c) =>
          c.ai_probability > b.ai_probability ||
          (c.ai_probability === b.ai_probability && c.nll > b.nll)
            ? c
            : b
        );
        const meanNll = pWins.reduce((s, c) => s + c.nll, 0) / pWins.length;
        const peakAiPct = Math.round(pPeak.ai_probability * 100);
        const fIndices = Array.from(personTrackFrames.get(pid)?.keys() || []);
        const firstSec = fIndices.length ? Math.min(...fIndices) / sampleFps : pWins[0].start_sec;
        const lastSec = fIndices.length ? Math.max(...fIndices) / sampleFps : pWins[pWins.length - 1].end_sec;
        const maxTurns = Math.max(...pWins.map((w) => w.torso_turn_count));
        const maxWrist = Math.max(...pWins.map((w) => w.wrist_speed));
        const signalSet = new Set(pPeak.signals || []);
        pWins.forEach((w) => {
          if (w.ai_probability >= 0.52) {
            w.signals?.forEach((s) => signalSet.add(s));
          }
        });
        const mergedSignals = Array.from(signalSet);
        const risk = aiProbToRiskLevel(pPeak.ai_probability, pPeak.nll);
        const behavior = buildPersonBehaviorText(
          pid,
          peakAiPct,
          maxTurns,
          maxWrist,
          pPeak.start_sec,
          pPeak.end_sec,
          mergedSignals
        );
        return {
          person_id: pid,
          frames_count: fIndices.length,
          windows_count: pWins.length,
          first_sec: Number(firstSec.toFixed(1)),
          last_sec: Number(lastSec.toFixed(1)),
          peak_start_sec: pPeak.start_sec,
          peak_end_sec: pPeak.end_sec,
          peak_nll: Number(pPeak.nll.toFixed(4)),
          mean_nll: Number(meanNll.toFixed(4)),
          peak_ai_pct: peakAiPct,
          risk_level: risk,
          is_flagged: risk !== 'Бага',
          torso_turns: maxTurns,
          wrist_speed: maxWrist,
          signals: mergedSignals,
          behavior_mn: behavior.mn,
          behavior_en: behavior.en,
        };
      })
      .sort((a, b) => b.peak_ai_pct - a.peak_ai_pct);

    // Build chart timeline evenly bucketed across the video (up to ~18 points)
    const bucketSize = Math.max(0.5, maxSec / 16);
    const timeline: TimelineChartPoint[] = [];
    for (let t = 0; t <= maxSec + 0.01; t += bucketSize) {
      const clampedT = Number(Math.min(maxSec, t).toFixed(1));
      const covering = windows.filter((w) => clampedT >= w.start_sec - 0.4 && clampedT <= w.end_sec + 0.4);
      if (covering.length > 0) {
        const top = covering.reduce((b, c) => (c.nll > b.nll ? c : b));
        timeline.push({
          sec: clampedT,
          nll: top.nll,
          ai_pct: Math.round(top.ai_probability * 100),
          person_id: top.person_id,
        });
      } else {
        // Use nearest window if sparse
        let nearest = windows[0];
        let bestDist = Infinity;
        for (const w of windows) {
          const mid = (w.start_sec + w.end_sec) * 0.5;
          const d = Math.abs(mid - clampedT);
          if (d < bestDist) {
            bestDist = d;
            nearest = w;
          }
        }
        timeline.push({
          sec: clampedT,
          nll: nearest.nll,
          ai_pct: Math.round(nearest.ai_probability * 100),
          person_id: nearest.person_id,
        });
      }
    }

    onProgress?.(100, 'Completed');

    return {
      model_source: STG_NF_MODEL_ID,
      pose_source: 'MoveNet MultiPose Lightning',
      tracker: 'BoundingBox Multi-Person Tracker',
      score_type: 'nll_bits_per_dimension',
      anomaly_score: peak.ai_probability,
      ai_probability: peak.ai_probability,
      calibrated: true,
      review_threshold: reviewThreshold,
      windows_analyzed: windows.length,
      invalid_windows: invalidWindows,
      sampled_frames: totalSamples,
      pose_frames: poseFrames,
      sample_fps: sampleFps,
      duration_sec: Number(maxSec.toFixed(2)),
      video_width: vw,
      video_height: vh,
      peak,
      peak_sec: peakSec,
      peak_window_start_sec: peakWinStartSec,
      peak_window_end_sec: peakWinEndSec,
      windows,
      review_candidates: reviewCandidates,
      people,
      timeline,
      frame_poses: framePoses,
    };
  } finally {
    detector?.dispose();
    URL.revokeObjectURL(objectUrl);
  }
}
