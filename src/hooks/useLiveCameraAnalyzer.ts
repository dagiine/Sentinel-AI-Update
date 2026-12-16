import { useEffect, useRef, useState } from 'react';
import {
  AlertItem,
  RiskLevel,
  VideoClipItem,
  formatNowTimestamp,
} from '../data/mockData';

interface UseLiveCameraAnalyzerOptions {
  phoneLiveConnected: boolean;
  phoneDeviceName: string;
  phoneLiveStream: MediaStream | null;
  phoneLiveFrameUrl: string | null;
  onAnomalyDetected: (alert: AlertItem, clip: VideoClipItem) => void;
  onAppendClipFrame?: (clipId: string, frameUrl: string) => void;
}

const ANALYSIS_WIDTH = 64;
const ANALYSIS_HEIGHT = 36;
const SAMPLE_INTERVAL_MS = 320;
const ALERT_COOLDOWN_MS = 15000;
const PRE_WINDOW_MS = 5200;
const POST_WINDOW_MS = 5000;

/**
 * Утасны шууд камерын кадр бүрийг бодит хугацаанд шинжилж:
 *  - Сүүлийн 5 секундийн кадрыг санах ойд буферлэнэ (-5с)
 *  - Сэжигтэй огцом хөдөлгөөн илэрвэл автоматаар анхааруулга үүсгэнэ
 *  - Илрүүлэлтийн дараах +5 секундийн кадрыг клип рүү үргэлжлүүлэн нэмнэ (+5с)
 */
export function useLiveCameraAnalyzer({
  phoneLiveConnected,
  phoneDeviceName,
  phoneLiveStream,
  phoneLiveFrameUrl,
  onAnomalyDetected,
  onAppendClipFrame,
}: UseLiveCameraAnalyzerOptions) {
  const [aiEnabled, setAiEnabled] = useState<boolean>(true);
  const [threshold, setThreshold] = useState<number>(0.72);
  const [liveScore, setLiveScore] = useState<number>(0.12);
  const [liveRisk, setLiveRisk] = useState<RiskLevel>('Бага');

  const latestFrameUrlRef = useRef<string | null>(phoneLiveFrameUrl);
  const latestStreamRef = useRef<MediaStream | null>(phoneLiveStream);
  const deviceNameRef = useRef<string>(phoneDeviceName);
  const thresholdRef = useRef<number>(threshold);
  const onAnomalyRef = useRef(onAnomalyDetected);
  const onAppendFrameRef = useRef(onAppendClipFrame);

  latestFrameUrlRef.current = phoneLiveFrameUrl;
  latestStreamRef.current = phoneLiveStream;
  deviceNameRef.current = phoneDeviceName;
  thresholdRef.current = threshold;
  onAnomalyRef.current = onAnomalyDetected;
  onAppendFrameRef.current = onAppendClipFrame;

  useEffect(() => {
    if (!phoneLiveConnected || !aiEnabled) {
      setLiveScore(0.12);
      setLiveRisk('Бага');
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = ANALYSIS_WIDTH;
    canvas.height = ANALYSIS_HEIGHT;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const snapCanvas = document.createElement('canvas');
    snapCanvas.width = 480;
    snapCanvas.height = 270;
    const snapCtx = snapCanvas.getContext('2d');

    const offscreenVideo = document.createElement('video');
    offscreenVideo.muted = true;
    offscreenVideo.playsInline = true;
    if (latestStreamRef.current) {
      offscreenVideo.srcObject = latestStreamRef.current;
      void offscreenVideo.play().catch(() => undefined);
    }

    let prevGray: Uint8Array | null = null;
    let lastAnalyzedUrl = '';
    let lastAlertAt = 0;
    let highStreak = 0;
    let alertSeq = 1;
    const scoreWindow: number[] = [];
    const preFramesBuffer: { ts: number; url: string }[] = [];
    let postCaptureClipId: string | null = null;
    let postCaptureUntil = 0;
    let cancelled = false;

    const processCurrentCanvas = (snapshotSource: CanvasImageSource, fallbackDataUrl?: string) => {
      if (cancelled) return;
      ctx.drawImage(snapshotSource, 0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
      const rgba = ctx.getImageData(0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT).data;
      const gray = new Uint8Array(ANALYSIS_WIDTH * ANALYSIS_HEIGHT);

      for (let p = 0, g = 0; p < rgba.length; p += 4, g++) {
        gray[g] = Math.round(rgba[p] * 0.299 + rgba[p + 1] * 0.587 + rgba[p + 2] * 0.114);
      }

      // Тоглуулагчид зориулсан авсаархан JPEG кадр бэлтгэх (-5с/+5с буферт)
      let currentFrameUrl = fallbackDataUrl || '';
      if (!currentFrameUrl && snapCtx) {
        snapCtx.drawImage(snapshotSource, 0, 0, snapCanvas.width, snapCanvas.height);
        currentFrameUrl = snapCanvas.toDataURL('image/jpeg', 0.65);
      }

      const now = Date.now();
      if (currentFrameUrl) {
        preFramesBuffer.push({ ts: now, url: currentFrameUrl });
        while (preFramesBuffer.length > 0 && now - preFramesBuffer[0].ts > PRE_WINDOW_MS) {
          preFramesBuffer.shift();
        }
        if (postCaptureClipId && now <= postCaptureUntil) {
          onAppendFrameRef.current?.(postCaptureClipId, currentFrameUrl);
        } else if (postCaptureClipId && now > postCaptureUntil) {
          postCaptureClipId = null;
        }
      }

      if (!prevGray) {
        prevGray = gray;
        return;
      }

      let totalDiff = 0;
      let upperDiff = 0;
      let lowerDiff = 0;
      const gridCols = 4;
      const gridRows = 3;
      const cellW = Math.floor(ANALYSIS_WIDTH / gridCols);
      const cellH = Math.floor(ANALYSIS_HEIGHT / gridRows);
      let maxCellDiff = 0;

      for (let gy = 0; gy < gridRows; gy++) {
        for (let gx = 0; gx < gridCols; gx++) {
          let cellSum = 0;
          const cellPixels = cellW * cellH;
          for (let y = gy * cellH; y < (gy + 1) * cellH; y++) {
            const rowOffset = y * ANALYSIS_WIDTH;
            for (let x = gx * cellW; x < (gx + 1) * cellW; x++) {
              const d = Math.abs(gray[rowOffset + x] - prevGray[rowOffset + x]);
              cellSum += d;
              totalDiff += d;
              if (gy < 2) upperDiff += d;
              else lowerDiff += d;
            }
          }
          const cellAvg = cellSum / Math.max(1, cellPixels);
          if (cellAvg > maxCellDiff) maxCellDiff = cellAvg;
        }
      }

      prevGray = gray;

      const meanDiff = totalDiff / gray.length;
      const upperRatio = upperDiff / Math.max(1, upperDiff + lowerDiff);

      const rawScore = Math.max(
        0.05,
        Math.min(
          0.98,
          0.07 +
            meanDiff * 0.025 +
            maxCellDiff * 0.017 +
            (upperRatio > 0.62 && maxCellDiff > 10 ? 0.12 : 0)
        )
      );

      scoreWindow.push(rawScore);
      if (scoreWindow.length > 4) scoreWindow.shift();
      const smoothed = scoreWindow.reduce((acc, v) => acc + v, 0) / scoreWindow.length;
      const roundedScore = Number(smoothed.toFixed(2));
      const risk: RiskLevel =
        roundedScore >= 0.72 ? 'Өндөр' : roundedScore >= 0.45 ? 'Дунд' : 'Бага';

      setLiveScore(roundedScore);
      setLiveRisk(risk);

      const activeThreshold = thresholdRef.current;
      if (rawScore >= activeThreshold || roundedScore >= activeThreshold) {
        highStreak += 1;
      } else {
        highStreak = 0;
      }

      const cooldownOk = now - lastAlertAt >= ALERT_COOLDOWN_MS;
      const shouldTrigger =
        cooldownOk && (highStreak >= 2 || rawScore >= Math.min(0.95, activeThreshold + 0.1));

      if (shouldTrigger) {
        lastAlertAt = now;
        highStreak = 0;

        const capturedPreFrames = preFramesBuffer.map((item) => item.url);
        const ts = formatNowTimestamp();
        const alertId = `INC-LIVE-${ts.slice(11).replace(/:/g, '')}-${alertSeq}`;
        const clipId = `CLIP-LIVE-${now}`;
        alertSeq += 1;

        postCaptureClipId = clipId;
        postCaptureUntil = now + POST_WINDOW_MS;

        const lrScore = Number(Math.max(0.45, roundedScore - 0.05).toFixed(2));
        const rfScore = Number(Math.min(0.98, roundedScore + 0.04).toFixed(2));
        const camLoc = deviceNameRef.current || 'Утасны шууд камер';

        const newAlert: AlertItem = {
          alert_id: alertId,
          timestamp: ts,
          camera_id: 'CAM-MOBILE',
          camera_name: `CAM-MOBILE — ${camLoc}`,
          camera_location: camLoc,
          video_clip_id: clipId,
          ml_score: roundedScore,
          logistic_regression_score: lrScore,
          random_forest_score: rfScore,
          risk_level: roundedScore >= 0.72 ? 'Өндөр' : 'Дунд',
          review_status: 'Шалгах шаардлагатай',
          is_new: true,
          movement_summary:
            upperRatio > 0.62
              ? 'Утасны шууд камерт гар болон дээд биеийн огцом хөдөлгөөн илэрлээ.'
              : 'Утасны шууд камерт хэвийн бус хурдан хөдөлгөөн бүртгэгдлээ.',
          movement_features: {
            orientation_changes_count: 3,
            hand_duration_sec: 1.9,
            sequence_duration_sec: 2.5,
            body_orientation_changes: `Бүсийн дээд хэсгийн идэвхжил ${Math.round(upperRatio * 100)}%`,
            hand_position_changes: `Оргил хөдөлгөөний эрчим ${maxCellDiff.toFixed(1)}`,
            movement_sequence: 'Өмнөх -5с → Илрүүлэлтийн мөч → Дараах +5с',
            movement_duration: '10.0 секунд (Шууд камер бичлэг)',
          },
          genai_explanation: `${camLoc} шууд урсгалаас богино хугацаанд огцом хөдөлгөөн илэрлээ (дундаж зөрүү: ${meanDiff.toFixed(1)}, бүсийн оргил: ${maxCellDiff.toFixed(1)}, AI оноо: ${Math.round(roundedScore * 100)}%). Өмнөх 5 болон дараагийн 5 секундийн бичлэгээр шалгана уу.`,
          employee_notes: '',
          reviewed_at: '',
          review_history: [],
        };

        const initialFrames =
          capturedPreFrames.length > 0
            ? capturedPreFrames
            : currentFrameUrl
              ? [currentFrameUrl]
              : [];

        const newClip: VideoClipItem = {
          clip_id: clipId,
          camera_id: 'CAM-MOBILE',
          camera_location: camLoc,
          source_type: 'cctv_clip',
          video_url: '',
          snapshot_url: currentFrameUrl,
          live_frames: initialFrames,
          event_frame_index: Math.max(0, initialFrames.length - 1),
          pre_seconds: 5.0,
          post_seconds: 5.0,
          event_offset_sec: 5.0,
          duration_seconds: 10.0,
          clip_window: `${ts.slice(11)} (-5с / +5с)`,
          event_timestamp: ts,
        };

        onAnomalyRef.current(newAlert, newClip);
      }
    };

    const timer = window.setInterval(() => {
      if (latestStreamRef.current && offscreenVideo.srcObject !== latestStreamRef.current) {
        offscreenVideo.srcObject = latestStreamRef.current;
        void offscreenVideo.play().catch(() => undefined);
      }

      if (latestStreamRef.current && offscreenVideo.readyState >= 2) {
        processCurrentCanvas(offscreenVideo, latestFrameUrlRef.current || undefined);
        return;
      }

      const frameUrl = latestFrameUrlRef.current;
      if (frameUrl && frameUrl !== lastAnalyzedUrl) {
        lastAnalyzedUrl = frameUrl;
        const img = new Image();
        img.onload = () => processCurrentCanvas(img, frameUrl);
        img.src = frameUrl;
      }
    }, SAMPLE_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      offscreenVideo.srcObject = null;
    };
  }, [phoneLiveConnected, aiEnabled]);

  return {
    aiEnabled,
    setAiEnabled,
    threshold,
    setThreshold,
    liveScore,
    liveRisk,
  };
}
