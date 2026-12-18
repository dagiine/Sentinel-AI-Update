import { useEffect, useRef, useState } from 'react';
import {
  formatNowTimestamp,
  type AlertItem,
  type RiskLevel,
  type VideoClipItem,
} from '../data/mockData';
import {
  drawTrackedPosesOverlay,
  estimateLiveImageOrVideoPoses,
  type TrackedPoseFrame,
} from '../lib/poseEstimatorBrowser';
import {
  aiProbToRiskLevel,
  buildPersonBehaviorText,
  computeWindowKinematics,
  nllToAiProbability,
  preprocessCoco17Window,
  scoreStgNfPreprocessed,
  STG_NF_SEQ_LEN,
  type ShopliftingSignal,
} from '../lib/stgNfEngine';

interface Options {
  liveConnected: boolean;
  cameraId: string;
  cameraLabel: string;
  liveStream: MediaStream | null;
  liveFrameUrl: string | null;
  onAnomalyDetected: (alert: AlertItem, clip: VideoClipItem) => void;
  onAppendClipFrame?: (clipId: string, frameUrl: string) => void;
  onFinalizeClipFrames?: (alert: AlertItem, clip: VideoClipItem, frames: string[]) => void;
}

export function useLiveCameraAnalyzer({
  liveConnected,
  cameraId,
  cameraLabel,
  liveStream,
  liveFrameUrl,
  onAnomalyDetected,
  onAppendClipFrame,
  onFinalizeClipFrames,
}: Options) {
  const [aiEnabled, setAiEnabled] = useState(true);
  const [threshold, setThreshold] = useState(0.68);
  const [liveScore, setLiveScore] = useState<number | null>(null);
  const [liveNll, setLiveNll] = useState<number | null>(null);
  const [liveStatus, setLiveStatus] = useState('Шинжилгээ идэвхгүй');
  const [liveRisk, setLiveRisk] = useState<RiskLevel | null>(null);
  const [livePoses, setLivePoses] = useState<TrackedPoseFrame[]>([]);
  const [liveFlaggedIds, setLiveFlaggedIds] = useState<string[]>([]);
  const [livePersonAiMap, setLivePersonAiMap] = useState<Record<string, number>>({});

  const thresholdRef = useRef(threshold);
  thresholdRef.current = threshold;
  const onAnomalyRef = useRef(onAnomalyDetected);
  onAnomalyRef.current = onAnomalyDetected;
  const onAppendClipFrameRef = useRef(onAppendClipFrame);
  onAppendClipFrameRef.current = onAppendClipFrame;
  const onFinalizeClipFramesRef = useRef(onFinalizeClipFrames);
  onFinalizeClipFramesRef.current = onFinalizeClipFrames;
  const latestFrameUrlRef = useRef<string | null>(liveFrameUrl);
  latestFrameUrlRef.current = liveFrameUrl;
  const cameraIdRef = useRef(cameraId);
  cameraIdRef.current = cameraId;
  const cameraLabelRef = useRef(cameraLabel);
  cameraLabelRef.current = cameraLabel;

  useEffect(() => {
    if (!aiEnabled || !liveConnected) {
      setLiveScore(null);
      setLiveNll(null);
      setLiveRisk(null);
      setLivePoses([]);
      setLiveFlaggedIds([]);
      setLivePersonAiMap({});
      setLiveStatus('Шинжилгээ идэвхгүй');
      return;
    }

    const hasStream = Boolean(liveStream?.getVideoTracks().length);
    const hasFrameUrl = Boolean(latestFrameUrlRef.current);
    if (!hasStream && !hasFrameUrl) {
      setLiveStatus('Камерын дүрс хүлээж байна…');
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 270;
    const ctx = canvas.getContext('2d');

    let hiddenVideo: HTMLVideoElement | null = null;
    if (hasStream && liveStream) {
      hiddenVideo = document.createElement('video');
      hiddenVideo.muted = true;
      hiddenVideo.playsInline = true;
      hiddenVideo.autoplay = true;
      hiddenVideo.setAttribute('aria-hidden', 'true');
      hiddenVideo.style.cssText =
        'position:fixed;left:-9999px;top:-9999px;width:2px;height:2px;opacity:0;pointer-events:none;';
      hiddenVideo.srcObject = liveStream;
      document.body.appendChild(hiddenVideo);
      void hiddenVideo.play().catch(() => undefined);
    }

    // Rolling buffers per person ID (up to 24 frames), grace miss counter, baseline NLL, and consecutive alert hits
    const personBuffers = new Map<string, [number, number, number][][]>();
    const personMissed = new Map<string, number>();
    const personNllHistory = new Map<string, number[]>();
    const personConsecutiveHits = new Map<string, number>();
    const snapshotRing: string[] = [];
    let activeClipId: string | null = null;
    let activeClipAlert: AlertItem | null = null;
    let activeClipObj: VideoClipItem | null = null;
    let activeClipFrames: string[] = [];
    let activeClipAppendLeft = 0;
    let lastProcessedFrameUrl: string | null = null;
    let lastAlertAt = 0;
    let timerId: ReturnType<typeof setTimeout> | undefined;

    setLiveStatus('MoveNet MultiPose + Dec04_1858 ажиллаж байна…');

    const step = async () => {
      if (cancelled || controller.signal.aborted || !ctx) return;

      try {
        let srcW = canvas.width;
        let srcH = canvas.height;
        let ready = false;

        const streamTrackLive = Boolean(
          liveStream?.getVideoTracks().some((t) => t.readyState === 'live')
        );
        if (
          streamTrackLive &&
          hiddenVideo &&
          hiddenVideo.readyState >= 2 &&
          hiddenVideo.videoWidth > 0
        ) {
          srcW = hiddenVideo.videoWidth;
          srcH = hiddenVideo.videoHeight;
          const scale = Math.min(1, 512 / Math.max(srcW, srcH));
          canvas.width = Math.max(160, Math.round(srcW * scale));
          canvas.height = Math.max(120, Math.round(srcH * scale));
          ctx.drawImage(hiddenVideo, 0, 0, canvas.width, canvas.height);
          ready = true;
        } else if (
          latestFrameUrlRef.current &&
          latestFrameUrlRef.current !== lastProcessedFrameUrl
        ) {
          const urlToLoad = latestFrameUrlRef.current;
          lastProcessedFrameUrl = urlToLoad;
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const im = new Image();
            im.onload = () => resolve(im);
            im.onerror = () => reject(new Error('Frame decode error'));
            im.src = urlToLoad;
          });
          if (cancelled) return;
          srcW = img.naturalWidth || 640;
          srcH = img.naturalHeight || 360;
          const scale = Math.min(1, 512 / Math.max(srcW, srcH));
          canvas.width = Math.max(160, Math.round(srcW * scale));
          canvas.height = Math.max(120, Math.round(srcH * scale));
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          ready = true;
        }

        if (ready && !cancelled) {
          const tracked = await estimateLiveImageOrVideoPoses(canvas, canvas.width, canvas.height);
          if (cancelled) return;
          setLivePoses(tracked);

          // Single-person tracker flicker continuity: carry buffer across minor ID reassignment
          if (tracked.length === 1 && !personBuffers.has(tracked[0].person_id) && personBuffers.size === 1) {
            const [prevId, prevBuf] = Array.from(personBuffers.entries())[0];
            const prevHist = personNllHistory.get(prevId) || [];
            personBuffers.delete(prevId);
            personMissed.delete(prevId);
            personNllHistory.delete(prevId);
            personBuffers.set(tracked[0].person_id, prevBuf);
            personNllHistory.set(tracked[0].person_id, prevHist);
          }

          // Update rolling pose track buffers with grace window of 10 missed frames (~1.3s)
          const activeIds = new Set(tracked.map((p) => p.person_id));
          for (const existingId of Array.from(personBuffers.keys())) {
            if (!activeIds.has(existingId)) {
              const misses = (personMissed.get(existingId) || 0) + 1;
              if (misses > 10) {
                personBuffers.delete(existingId);
                personMissed.delete(existingId);
                personNllHistory.delete(existingId);
              } else {
                personMissed.set(existingId, misses);
              }
            } else {
              personMissed.set(existingId, 0);
            }
          }

          let bestNll: number | null = null;
          let bestAi = 0;
          let bestPersonId = '';
          let bestTurns = 0;
          let bestWrist = 0;
          let bestSignals: ShopliftingSignal[] = [];

          const nextFlagged: string[] = [];
          const nextAiMap: Record<string, number> = {};

          for (const person of tracked) {
            const buf = personBuffers.get(person.person_id) || [];
            buf.push(person.keypoints);
            if (buf.length > STG_NF_SEQ_LEN) buf.shift();
            personBuffers.set(person.person_id, buf);
            personMissed.set(person.person_id, 0);

            if (buf.length >= 16) {
              // Pad briefly during the first ~2s warmup, then run full 24-frame rolling window
              const win24 =
                buf.length === STG_NF_SEQ_LEN
                  ? buf
                  : [...buf, ...Array(STG_NF_SEQ_LEN - buf.length).fill(buf[buf.length - 1])];
              try {
                const prep = preprocessCoco17Window(win24, srcW, srcH);
                const nll = scoreStgNfPreprocessed(prep);
                const hist = personNllHistory.get(person.person_id) || [];
                const baselineNll =
                  hist.length >= 6
                    ? [...hist].sort((a, b) => a - b)[Math.floor(hist.length * 0.2)]
                    : undefined;
                hist.push(nll);
                if (hist.length > 36) hist.shift();
                personNllHistory.set(person.person_id, hist);

                const kin = computeWindowKinematics(win24);
                const aiProb = nllToAiProbability(nll, kin, baselineNll);
                const aiPct = Math.round(aiProb * 100);
                nextAiMap[person.person_id] = aiPct;
                const qualifies =
                  aiProb >= thresholdRef.current &&
                  (kin.signals.length > 0 || aiProb >= Math.max(thresholdRef.current, 0.78));
                if (qualifies) {
                  const nextHits = (personConsecutiveHits.get(person.person_id) || 0) + 1;
                  personConsecutiveHits.set(person.person_id, nextHits);
                  if (nextHits >= 2) {
                    nextFlagged.push(person.person_id);
                  }
                } else {
                  personConsecutiveHits.set(person.person_id, 0);
                }

                if (bestNll === null || aiProb > bestAi) {
                  bestNll = nll;
                  bestAi = aiProb;
                  bestPersonId = person.person_id;
                  bestTurns = kin.torsoTurns;
                  bestWrist = kin.wristSpeed;
                  bestSignals = kin.signals;
                }
              } catch {
                // ignore stationary/degenerate frames
              }
            }
          }

          setLiveFlaggedIds(nextFlagged);
          setLivePersonAiMap(nextAiMap);

          // Store annotated snapshot for incident playback
          const snapCanvas = document.createElement('canvas');
          snapCanvas.width = canvas.width;
          snapCanvas.height = canvas.height;
          const sctx = snapCanvas.getContext('2d');
          let snapUrl = '';
          if (sctx) {
            sctx.drawImage(canvas, 0, 0);
            drawTrackedPosesOverlay(sctx, snapCanvas.width, snapCanvas.height, tracked, {
              flaggedPersonIds: new Set(nextFlagged),
              personAiPctMap: nextAiMap,
              showCoordinates: true,
              compact: true,
            });
            snapUrl = snapCanvas.toDataURL('image/jpeg', 0.72);
            snapshotRing.push(snapUrl);
            if (snapshotRing.length > 28) snapshotRing.shift();
          }

          if (activeClipId && activeClipAppendLeft > 0 && snapUrl) {
            onAppendClipFrameRef.current?.(activeClipId, snapUrl);
            activeClipFrames.push(snapUrl);
            activeClipAppendLeft -= 1;
            if (activeClipAppendLeft === 0 && activeClipAlert && activeClipObj) {
              onFinalizeClipFramesRef.current?.(activeClipAlert, activeClipObj, [
                ...activeClipFrames,
              ]);
              activeClipAlert = null;
              activeClipObj = null;
            }
          }

          if (bestNll !== null) {
            const risk = aiProbToRiskLevel(bestAi, bestNll);
            setLiveNll(Number(bestNll.toFixed(4)));
            setLiveScore(bestAi);
            setLiveRisk(risk);
            setLiveStatus(
              `${tracked.length} хүн · ${bestPersonId} NLL ${bestNll.toFixed(2)} (AI ${Math.round(
                bestAi * 100
              )}%)`
            );

            const nowMs = Date.now();
            const hits = personConsecutiveHits.get(bestPersonId) || 0;
            if (bestAi >= thresholdRef.current && hits >= 2 && nowMs - lastAlertAt > 10000) {
              lastAlertAt = nowMs;
              const nowStr = formatNowTimestamp();
              const activeCamId = cameraIdRef.current || 'CAM-MOBILE';
              const activeCamLabel = cameraLabelRef.current || 'Шууд камер';
              const uniqueSuffix = nowMs.toString(36).toUpperCase().slice(-6);
              const clipId = `CLIP-LIVE-${uniqueSuffix}`;
              const alertId = `INC-L-${uniqueSuffix}`;
              const behavior = buildPersonBehaviorText(
                bestPersonId,
                Math.round(bestAi * 100),
                bestTurns,
                bestWrist,
                0,
                3.0,
                bestSignals
              );

              const clip: VideoClipItem = {
                clip_id: clipId,
                camera_id: activeCamId,
                camera_location: activeCamLabel,
                source_type: 'demo_clip',
                video_url: '',
                live_frames: [...snapshotRing],
                event_frame_index: Math.max(0, snapshotRing.length - 1),
                pre_seconds: 5,
                post_seconds: 5,
                event_offset_sec: 5.0,
                duration_seconds: 10.0,
                clip_window: `Шууд камерын бичлэг · ${nowStr.slice(11)} (-5с / +5с)`,
                event_timestamp: nowStr,
              };

              const alert: AlertItem = {
                alert_id: alertId,
                timestamp: nowStr,
                camera_id: activeCamId,
                camera_name: `${activeCamId} — ${activeCamLabel}`,
                camera_location: activeCamLabel,
                video_clip_id: clipId,
                ml_score: bestAi,
                logistic_regression_score: null,
                random_forest_score: null,
                risk_level: risk,
                review_status: 'Шалгах шаардлагатай',
                is_new: true,
                has_saved_clip: snapshotRing.length > 0,
                movement_summary: behavior.mn,
                movement_features: {
                  orientation_changes_count: bestTurns,
                  hand_duration_sec: 2.0,
                  sequence_duration_sec: 3.0,
                  body_orientation_changes: `${bestPersonId}: их бие ${bestTurns} удаа эргэсэн (NLL ${bestNll.toFixed(3)})`,
                  hand_position_changes: `Гарын харьцангуй хурд ${bestWrist.toFixed(2)}x`,
                  movement_sequence: 'Шууд камер → MoveNet Pose → Dec04_1858 STG-NF',
                  movement_duration: '3.0 секунд (24 кадр)',
                },
                genai_explanation: behavior.mn,
                employee_notes: '',
                reviewed_at: '',
                review_history: [],
              };

              activeClipId = clipId;
              activeClipAlert = alert;
              activeClipObj = clip;
              activeClipFrames = [...snapshotRing];
              activeClipAppendLeft = 20;

              onAnomalyRef.current(alert, clip);
            }
          } else if (tracked.length > 0) {
            const maxBuf = Math.max(...Array.from(personBuffers.values()).map((b) => b.length), 0);
            setLiveStatus(
              `${tracked.length} хүн илэрлээ · дараалал ${maxBuf}/16 кадр`
            );
          } else {
            setLiveStatus('Хүн илрээгүй — шууд дүрс хянаж байна');
          }
        }
      } catch (err) {
        if (!cancelled) {
          setLiveStatus(err instanceof Error ? err.message : 'Шууд шинжилгээний алдаа');
        }
      }

      if (!cancelled) {
        timerId = setTimeout(() => {
          void step();
        }, 125);
      }
    };

    void step();

    return () => {
      cancelled = true;
      controller.abort();
      if (timerId) clearTimeout(timerId);
      if (hiddenVideo) {
        hiddenVideo.srcObject = null;
        hiddenVideo.remove();
      }
    };
  }, [aiEnabled, liveConnected, liveStream, Boolean(liveFrameUrl)]);

  return {
    aiEnabled,
    setAiEnabled,
    threshold,
    setThreshold,
    liveScore,
    liveNll,
    liveStatus,
    liveRisk,
    livePoses,
    liveFlaggedIds,
    livePersonAiMap,
  };
}
