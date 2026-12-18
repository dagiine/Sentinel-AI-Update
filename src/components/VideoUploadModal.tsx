import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  AlertItem,
  CameraItem,
  VideoClipItem,
  formatNowTimestamp,
} from '../data/mockData';
import { useLang } from '../lib/i18n';
import { analyzeVideo, type PersonAnalysisSummary, type VideoResult } from '../lib/stgNF';
import { aiProbToRiskLevel } from '../lib/stgNfEngine';
import { drawTrackedPosesOverlay, type TrackedPoseFrame } from '../lib/poseEstimatorBrowser';
import { RiskBadge } from './Badges';

const TEST_VIDEOS = [
  {
    filename: '01_shelf_concealment.mp4',
    titleMn: 'Тавиураас бараа авч нуух',
    titleEn: 'Shelf concealment',
    metaMn: '7.5с · AI ~89% · Өндөр',
    metaEn: '7.5s · AI ~89% · High',
  },
  {
    filename: '02_crouch_pocket_theft.mp4',
    titleMn: 'Бөхийж доод тавиураас авах',
    titleEn: 'Low-shelf crouch & conceal',
    metaMn: '7.5с · AI ~87% · Өндөр',
    metaEn: '7.5s · AI ~87% · High',
  },
  {
    filename: '03_multi_person_shoplift.mp4',
    titleMn: 'Олон хүнтэй эгнээ',
    titleEn: 'Multi-person aisle',
    metaMn: '8.0с · ID 01 ~88% / ID 02 ~51%',
    metaEn: '8.0s · ID 01 ~88% / ID 02 ~51%',
  },
] as const;

interface Props {
  open: boolean;
  cameras: CameraItem[];
  existingAlertsCount: number;
  onClose: () => void;
  onAnalysisComplete: (alert: AlertItem, clip: VideoClipItem) => void;
}

export function VideoUploadModal({
  open,
  cameras,
  existingAlertsCount,
  onClose,
  onAnalysisComplete,
}: Props) {
  const { lang } = useLang();
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<VideoResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressStage, setProgressStage] = useState('');

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopPeakWindow, setLoopPeakWindow] = useState(false);
  const [showCoords, setShowCoords] = useState(true);
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [chartMetric, setChartMetric] = useState<'nll' | 'ai'>('ai');
  const [loadingSample, setLoadingSample] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      setFile(null);
      setResult(null);
      setError('');
      setBusy(false);
      setProgressPct(0);
      setProgressStage('');
      setCurrentTime(0);
      setIsPlaying(false);
      setLoopPeakWindow(false);
      setSelectedPersonId(null);
      setLoadingSample(null);
    }
    return () => abortRef.current?.abort();
  }, [open]);

  const activePeakSec = useMemo(() => {
    if (!result) return 0;
    if (selectedPersonId) {
      const p = result.people.find((item) => item.person_id === selectedPersonId);
      if (p) return Number(((p.peak_start_sec + p.peak_end_sec) * 0.5).toFixed(2));
    }
    return result.peak_sec;
  }, [result, selectedPersonId]);

  const winStart = useMemo(
    () => (result ? Math.max(0, Number((activePeakSec - 5).toFixed(2))) : 0),
    [result, activePeakSec]
  );
  const winEnd = useMemo(
    () => (result ? Math.min(result.duration_sec, Number((activePeakSec + 5).toFixed(2))) : 0),
    [result, activePeakSec]
  );

  // Sync pose skeleton + joint coordinates canvas with video playback
  const currentPoses: TrackedPoseFrame[] = useMemo(() => {
    if (!result) return [];
    const targetIdx = Math.max(
      0,
      Math.min(result.sampled_frames - 1, Math.round(currentTime * result.sample_fps))
    );
    for (let delta = 0; delta <= 2; delta++) {
      if (result.frame_poses[targetIdx + delta]?.length) return result.frame_poses[targetIdx + delta];
      if (delta > 0 && result.frame_poses[targetIdx - delta]?.length) {
        return result.frame_poses[targetIdx - delta];
      }
    }
    return [];
  }, [result, currentTime]);

  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    const video = videoRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!result) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const w = video?.videoWidth || result.video_width || 640;
    const h = video?.videoHeight || result.video_height || 360;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const flaggedIds = new Set(result.people.filter((p) => p.is_flagged).map((p) => p.person_id));
    const aiMap: Record<string, number> = {};
    result.people.forEach((p) => {
      aiMap[p.person_id] = p.peak_ai_pct;
    });

    drawTrackedPosesOverlay(ctx, canvas.width, canvas.height, currentPoses, {
      flaggedPersonIds: flaggedIds,
      selectedPersonId,
      showCoordinates: showCoords,
      compact: true,
      personAiPctMap: aiMap,
    });
  }, [result, currentPoses, showCoords, selectedPersonId]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !isPlaying) return;
    let raf = 0;
    const tick = () => {
      const t = vid.currentTime;
      setCurrentTime(t);
      if (loopPeakWindow && result && t >= winEnd) {
        vid.currentTime = winStart;
      }
      if (!vid.paused && !vid.ended) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, loopPeakWindow, result, winStart, winEnd]);

  const seekTo = (sec: number, autoPlay = false) => {
    const vid = videoRef.current;
    if (!vid) return;
    const clamped = Math.max(0, Math.min(vid.duration || result?.duration_sec || sec, sec));
    vid.currentTime = clamped;
    setCurrentTime(clamped);
    if (autoPlay) {
      void vid.play().catch(() => undefined);
    }
  };

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play().catch(() => undefined);
    } else {
      vid.pause();
    }
  };

  const runAnalysis = async () => {
    if (!file) return;
    if (file.size > 120 * 1024 * 1024) {
      setError(
        lang === 'en'
          ? 'Video exceeds 120 MB limit. Please trim or compress the clip.'
          : 'Видео 120 MB-аас их байна. Богино хэсэг болгож оруулна уу.'
      );
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError('');
    setResult(null);
    setProgressPct(4);
    setProgressStage(
      lang === 'en' ? 'Preparing Pose + Dec04_1858…' : 'Pose + Dec04_1858 бэлдэж байна…'
    );
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4';
      const value = await analyzeVideo(file, ext, controller.signal, (pct, stage) => {
        setProgressPct(pct);
        setProgressStage(stage);
      });
      if (!controller.signal.aborted) {
        setResult(value);
        setSelectedPersonId(value.peak.person_id);
        setTimeout(() => seekTo(Math.max(0, value.peak_sec - 1.5), false), 60);
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false);
      }
    }
  };

  const loadTestVideo = async (filename: string) => {
    if (busy || loadingSample) return;
    setLoadingSample(filename);
    setError('');
    setResult(null);
    setCurrentTime(0);
    setSelectedPersonId(null);
    try {
      const res = await fetch(`/test-video/${filename}`);
      if (!res.ok) {
        throw new Error(
          lang === 'en'
            ? `Failed to load test clip (${res.status})`
            : `Туршилтын бичлэг ачаалж чадсангүй (${res.status})`
        );
      }
      const blob = await res.blob();
      const sampleFile = new File([blob], filename, { type: blob.type || 'video/mp4' });
      setFile(sampleFile);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingSample(null);
    }
  };

  const handleSaveAsIncident = () => {
    if (!result || !file) return;
    const cam = cameras[0];
    const camId = cam?.camera_id || 'CAM-01';
    const camLoc = cam?.location || 'Байршуулсан бичлэг';
    const camName = cam?.name || `${camId} — ${camLoc}`;
    const nowStr = formatNowTimestamp();
    const nextNum = 200 + existingAlertsCount;
    const clipId = `CLIP-UPL-${nextNum}`;
    const persistentVideoUrl = URL.createObjectURL(file);
    const topPerson = result.people[0];
    const mlScore = result.ai_probability;
    const riskLevel = aiProbToRiskLevel(mlScore, result.peak.nll);
    const flaggedPersonIds = result.people.filter((p) => p.is_flagged).map((p) => p.person_id);
    const personAiPctMap: Record<string, number> = {};
    result.people.forEach((p) => {
      personAiPctMap[p.person_id] = p.peak_ai_pct;
    });

    const newClip: VideoClipItem = {
      clip_id: clipId,
      camera_id: camId,
      camera_location: camLoc,
      source_type: 'cctv_clip',
      video_url: persistentVideoUrl,
      pre_seconds: 5,
      post_seconds: 5,
      event_offset_sec: result.peak_sec,
      duration_seconds: result.duration_sec,
      clip_window: `${file.name} · оргил ${result.peak_sec.toFixed(1)}с (-5с / +5с)`,
      event_timestamp: nowStr,
      frame_poses: result.frame_poses,
      sample_fps: result.sample_fps,
      flagged_person_ids: flaggedPersonIds,
      person_ai_pct_map: personAiPctMap,
    };

    const newAlert: AlertItem = {
      alert_id: `INC-2026-${nextNum}`,
      timestamp: nowStr,
      camera_id: camId,
      camera_name: camName,
      camera_location: camLoc,
      video_clip_id: clipId,
      ml_score: mlScore,
      logistic_regression_score: null,
      random_forest_score: null,
      risk_level: riskLevel,
      review_status: 'Шалгах шаардлагатай',
      is_new: true,
      movement_summary:
        topPerson?.behavior_mn ||
        `${result.people.length} хүн илэрсэн · Оргил NLL ${result.peak.nll.toFixed(4)} (${result.peak_sec.toFixed(1)}с)`,
      movement_features: {
        orientation_changes_count: result.peak.torso_turn_count,
        hand_duration_sec: Number(
          Math.max(0.8, result.peak.end_sec - result.peak.start_sec).toFixed(1)
        ),
        sequence_duration_sec: Number(
          (result.peak.end_sec - result.peak.start_sec).toFixed(1)
        ),
        body_orientation_changes: `${result.peak.person_id}: их бие ${result.peak.torso_turn_count} удаа эргэсэн (Peak NLL ${result.peak.nll.toFixed(4)})`,
        hand_position_changes: `Гарын харьцангуй хурд ${result.peak.wrist_speed.toFixed(2)}x · ${result.people.length} хүний траектор шинжлэгдсэн`,
        movement_sequence: `${winStart.toFixed(1)}с → Оргил ${result.peak_sec.toFixed(1)}с → ${winEnd.toFixed(1)}с`,
        movement_duration: `${result.duration_sec.toFixed(1)} секунд (${result.pose_frames} кадр)`,
      },
      genai_explanation: topPerson?.behavior_mn || '',
      employee_notes: '',
      reviewed_at: '',
      review_history: [],
    };

    onAnalysisComplete(newAlert, newClip);
  };

  // Compact responsive SVG chart geometry for 540px dialog
  const chartGeom = useMemo(() => {
    if (!result || result.timeline.length === 0) return null;
    const pts = result.timeline;
    const w = 460;
    const h = 180;
    const padL = 38;
    const padR = 12;
    const padT = 14;
    const padB = 26;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const isNll = chartMetric === 'nll';
    const rawVals = pts.map((p) => (isNll ? p.nll : p.ai_pct));
    const minVal = isNll
      ? Math.max(0.75, Math.floor(Math.min(...rawVals, 1.4) * 4) / 4)
      : 0;
    const maxVal = isNll
      ? Math.max(3.5, Math.ceil(Math.max(...rawVals, 2.5) * 4) / 4)
      : 100;
    const range = Math.max(0.25, maxVal - minVal);
    const maxSec = Math.max(1, result.duration_sec);

    const xOf = (sec: number) => padL + (Math.min(maxSec, Math.max(0, sec)) / maxSec) * plotW;
    const yOf = (val: number) =>
      padT + plotH - ((Math.min(maxVal, Math.max(minVal, val)) - minVal) / range) * plotH;

    const coords = pts.map((p) => ({
      ...p,
      x: xOf(p.sec),
      y: yOf(isNll ? p.nll : p.ai_pct),
    }));

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
      const val = minVal + range * t;
      return {
        y: yOf(val),
        label: isNll ? val.toFixed(2).replace(/\.00$/, '') : `${Math.round(val)}%`,
      };
    });

    const stepSec = maxSec <= 10 ? 2 : maxSec <= 30 ? 5 : 10;
    const xTicks: { x: number; label: string }[] = [];
    for (let s = 0; s <= maxSec + 0.01; s += stepSec) {
      xTicks.push({ x: xOf(s), label: `${Math.round(s)}s` });
    }

    return {
      w,
      h,
      padT,
      padB,
      plotH,
      coords,
      linePath,
      yTicks,
      xTicks,
      bandX1: xOf(winStart),
      bandX2: xOf(winEnd),
      playX: xOf(currentTime),
      peakX: xOf(activePeakSec),
    };
  }, [result, chartMetric, winStart, winEnd, currentTime, activePeakSec]);

  if (!open || typeof document === 'undefined') return null;

  const relOffset = result ? currentTime - activePeakSec : 0;
  const relLabel =
    Math.abs(relOffset) < 0.25
      ? lang === 'en'
        ? 'Peak (0.0s)'
        : 'Оргил (0.0с)'
      : `${relOffset >= 0 ? '+' : ''}${relOffset.toFixed(1)}${lang === 'en' ? 's' : 'с'}`;

  return createPortal(
    <div
      style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0 }}
      className="z-[9999] bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={
        lang === 'en'
          ? 'Detect Suspicious Activity in Video'
          : 'Бичлэгнээс сэжигтэй үйлдэл илрүүлэх'
      }
    >
      <div className="w-full max-w-[540px] max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2.5rem)] overflow-y-auto rounded-[24px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] text-[#161616] dark:text-[#efece6] p-4 sm:p-5 space-y-3.5 shadow-2xl">
        {/* Header — no left icon, no subtitle */}
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#e7e4de] dark:border-[#262523]">
          <h2 className="text-sm sm:text-base font-semibold tracking-[-0.02em] truncate">
            {lang === 'en'
              ? 'Detect Suspicious Activity in Video'
              : 'Бичлэгнээс сэжигтэй үйлдэл илрүүлэх'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'en' ? 'Close' : 'Хаах'}
            className="p-1.5 rounded-full text-[#65635e] dark:text-[#8e8c87] hover:text-[#161616] dark:hover:text-[#efece6] hover:bg-[#f7f5f0] dark:hover:bg-[#161616] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Upload Area (Upload icon here only) + Analyze Button (no Upload icon) */}
        <div className="rounded-[16px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] p-3.5 space-y-3">
          <label className="flex items-center justify-between gap-3 rounded-[14px] border border-dashed border-[#c7c2b8] dark:border-[#3a3936] bg-[#ffffff] dark:bg-[#111110] hover:border-[#8e8c87] px-3.5 py-3 text-xs cursor-pointer transition-colors">
            <div className="flex items-center gap-2.5 min-w-0">
              <Upload className="w-4 h-4 text-[#65635e] dark:text-[#a5efd9] shrink-0" />
              <span className="truncate font-medium">
                {file
                  ? `${file.name} (${(file.size / (1024 * 1024)).toFixed(1)} MB)`
                  : lang === 'en'
                    ? 'Choose video file (MP4 / MOV / WebM)…'
                    : 'Бичлэг оруулах (MP4 / MOV / WebM)…'}
              </span>
            </div>
            <span className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] px-2.5 py-1 text-[11px] font-semibold shrink-0">
              {lang === 'en' ? 'Browse' : 'Сонгох'}
            </span>
            <input
              type="file"
              accept=".mp4,.mov,.avi,.mkv,.webm,video/*"
              disabled={busy}
              onChange={(e) => {
                const next = e.target.files?.[0] ?? null;
                setFile(next);
                setResult(null);
                setError('');
                setCurrentTime(0);
                setSelectedPersonId(null);
              }}
              className="hidden"
            />
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!file || busy}
              onClick={() => void runAnalysis()}
              className="flex-1 rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 disabled:opacity-45 py-2.5 px-4 text-xs font-semibold transition-opacity cursor-pointer"
            >
              {busy
                ? lang === 'en'
                  ? `Analyzing ${progressPct}%`
                  : `Шинжилж байна ${progressPct}%`
                : lang === 'en'
                  ? 'Analyze Video'
                  : 'Шинжлэх'}
            </button>
            <button
              type="button"
              onClick={() => {
                abortRef.current?.abort();
                setBusy(false);
                onClose();
              }}
              className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] hover:border-[#8e8c87] text-[#161616] dark:text-[#efece6] py-2.5 px-4 text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              {lang === 'en' ? 'Cancel' : 'Болих'}
            </button>
          </div>

          {busy && (
            <div className="space-y-1.5 pt-0.5">
              <div className="flex justify-between text-[11px] font-mono-tabular text-[#65635e] dark:text-[#a5efd9]">
                <span className="truncate pr-2">{progressStage}</span>
                <span>{progressPct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#e7e4de] dark:bg-[#262523] overflow-hidden">
                <div
                  className="h-full bg-[#237a4b] dark:bg-[#5fb477] transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-[12px] border border-[#f5c2c0] dark:border-[#5e2926] bg-[#fef3f2] dark:bg-[#231211] px-3 py-2 text-xs text-[#ba3d2c] dark:text-[#ed5145]"
            >
              {error}
            </div>
          )}

          {/* Built-in test-video clips */}
          <div className="pt-2 border-t border-[#e7e4de] dark:border-[#262523] space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#161616] dark:text-[#efece6]">
                {lang === 'en' ? 'Test Videos (test-video)' : 'Туршилтын бичлэгүүд (test-video)'}
              </span>
              <span className="text-[10px] text-[#65635e] dark:text-[#8e8c87]">
                {lang === 'en' ? 'Simulated CCTV clips' : 'CCTV загвар бичлэг'}
              </span>
            </div>
            <div className="space-y-1.5">
              {TEST_VIDEOS.map((tv) => {
                const isSelected = file?.name === tv.filename;
                const isLoading = loadingSample === tv.filename;
                return (
                  <div
                    key={tv.filename}
                    className={`flex items-center justify-between gap-2 rounded-[12px] border px-3 py-2 text-[11px] transition-colors ${
                      isSelected
                        ? 'border-[#161616] dark:border-[#a5efd9] bg-[#ffffff] dark:bg-[#111110]'
                        : 'border-[#e7e4de] dark:border-[#262523] bg-[#ffffff] dark:bg-[#111110]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#161616] dark:text-[#efece6] truncate">
                        {lang === 'en' ? tv.titleEn : tv.titleMn}
                      </div>
                      <div className="font-mono-tabular text-[10px] text-[#65635e] dark:text-[#8e8c87] truncate">
                        {tv.filename} · {lang === 'en' ? tv.metaEn : tv.metaMn}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy || Boolean(loadingSample)}
                        onClick={() => void loadTestVideo(tv.filename)}
                        className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#161616] dark:hover:border-[#a5efd9] px-2.5 py-1 text-[10.5px] font-semibold text-[#161616] dark:text-[#efece6] disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-2.5 h-2.5" />
                        {isLoading
                          ? lang === 'en'
                            ? 'Loading…'
                            : 'Ачаалж…'
                          : lang === 'en'
                            ? 'Watch'
                            : 'Үзэх'}
                      </button>
                      <a
                        href={`/test-video/${tv.filename}`}
                        download={tv.filename}
                        aria-label={`${lang === 'en' ? 'Download' : 'Татах'} ${tv.filename}`}
                        className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] hover:border-[#8e8c87] p-1.5 text-[#65635e] dark:text-[#bfbcb7] inline-flex items-center justify-center"
                      >
                        <Download className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Video Player + Pose Skeleton & Keypoint Coordinate Overlay */}
        {previewUrl && (
          <div className="rounded-[16px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e7e4de] dark:border-[#262523] px-3 py-2 text-xs">
              <div className="flex items-center gap-2 font-mono-tabular">
                <span className="font-semibold">
                  {currentTime.toFixed(1)}s /{' '}
                  {(result?.duration_sec || videoRef.current?.duration || 0).toFixed(1)}s
                </span>
                {result && (
                  <span className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] px-2 py-0.5 text-[10px] font-semibold text-[#ba3d2c] dark:text-[#ed5145]">
                    {relLabel}
                  </span>
                )}
              </div>

              {result && (
                <button
                  type="button"
                  onClick={() => setShowCoords((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    showCoords
                      ? 'border-[#161616] dark:border-[#a5efd9] bg-[#161616] text-[#efece6] dark:bg-[#a5efd9]/15 dark:text-[#a5efd9]'
                      : 'border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] text-[#65635e] dark:text-[#8e8c87]'
                  }`}
                >
                  {showCoords ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  {lang === 'en' ? 'Skeleton & Coords' : 'Араг яс / Координат'}
                </button>
              )}
            </div>

            <div className="relative bg-[#080807] aspect-video max-h-[260px] w-full flex items-center justify-center overflow-hidden">
              <video
                ref={videoRef}
                src={previewUrl}
                controls
                playsInline
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                onSeeked={(e) => setCurrentTime(e.currentTarget.currentTime)}
                className="w-full h-full object-contain"
              />
              <canvas
                ref={overlayCanvasRef}
                className="pointer-events-none absolute inset-0 w-full h-full object-contain"
              />

              {result && currentPoses.length > 0 && (
                <div className="pointer-events-none absolute top-2 left-2 rounded-full bg-black/70 px-2.5 py-0.5 font-mono-tabular text-[10px] text-[#a5efd9]">
                  {currentPoses.length} {lang === 'en' ? 'subject(s)' : 'хүн'}
                </div>
              )}
            </div>

            {result && (
              <div className="border-t border-[#e7e4de] dark:border-[#262523] p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] px-3 py-1 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    <span>
                      {lang === 'en'
                        ? isPlaying
                          ? 'Pause'
                          : 'Play'
                        : isPlaying
                          ? 'Зогс'
                          : 'Тоглуулах'}
                    </span>
                  </button>

                  {[
                    { label: '-5с', target: activePeakSec - 5 },
                    { label: '-2с', target: activePeakSec - 2 },
                    { label: lang === 'en' ? 'Peak' : 'Оргил', target: activePeakSec, isPeak: true },
                    { label: '+2с', target: activePeakSec + 2 },
                    { label: '+5с', target: activePeakSec + 5 },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      type="button"
                      onClick={() => {
                        setLoopPeakWindow(false);
                        seekTo(Math.max(0, Math.min(result.duration_sec, btn.target)), false);
                      }}
                      className={`rounded-full px-2.5 py-1 text-[10.5px] font-mono-tabular font-semibold border transition-colors cursor-pointer ${
                        btn.isPeak
                          ? 'border-[#ba3d2c] dark:border-[#ed5145] bg-[#fef3f2] dark:bg-[#231211] text-[#ba3d2c] dark:text-[#ed5145]'
                          : 'border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] hover:border-[#8e8c87]'
                      }`}
                    >
                      {btn.label}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => {
                      const next = !loopPeakWindow;
                      setLoopPeakWindow(next);
                      if (next) seekTo(winStart, true);
                    }}
                    className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold border inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      loopPeakWindow
                        ? 'border-[#237a4b] dark:border-[#5fb477] bg-[#e9f5ee] dark:bg-[#12241a] text-[#237a4b] dark:text-[#5fb477]'
                        : 'border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110]'
                    }`}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>±5с</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular text-[10px] text-[#65635e] dark:text-[#8e8c87] w-8">
                    0.0s
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={result.duration_sec}
                    step={0.05}
                    value={Math.min(currentTime, result.duration_sec)}
                    onChange={(e) => seekTo(Number(e.target.value), false)}
                    className="flex-1 accent-[#161616] dark:accent-[#a5efd9] cursor-pointer"
                  />
                  <span className="font-mono-tabular text-[10px] text-[#65635e] dark:text-[#8e8c87] w-10 text-right">
                    {result.duration_sec.toFixed(1)}s
                  </span>
                </div>

                {showCoords && currentPoses.length > 0 && (
                  <div className="rounded-[12px] border border-[#e7e4de] dark:border-[#262523] bg-[#ffffff] dark:bg-[#111110] p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[10.5px] text-[#65635e] dark:text-[#8e8c87]">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#161616] dark:text-[#efece6]">
                        <Crosshair className="w-3 h-3 text-[#237a4b] dark:text-[#5fb477]" />
                        {lang === 'en'
                          ? `Joint Coordinates @ ${currentTime.toFixed(2)}s`
                          : `Үе мөчний координат (${currentTime.toFixed(2)}с)`}
                      </span>
                      <span className="font-mono-tabular">
                        {result.video_width}×{result.video_height}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {currentPoses.map((pose) => {
                        const nose = pose.keypoints[0];
                        const lWri = pose.keypoints[9];
                        const rWri = pose.keypoints[10];
                        const lHip = pose.keypoints[11];
                        return (
                          <div
                            key={pose.person_id}
                            className="rounded-[8px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] px-2 py-1.5 font-mono-tabular text-[10px] grid grid-cols-2 gap-x-2 gap-y-0.5 text-[#5e5c57] dark:text-[#bfbcb7]"
                          >
                            <span className="font-semibold text-[#161616] dark:text-[#a5efd9]">
                              {pose.person_id} ({pose.score.toFixed(2)})
                            </span>
                            <span>
                              N[{nose[0].toFixed(2)},{nose[1].toFixed(2)}] · LH[{lHip[0].toFixed(2)},
                              {lHip[1].toFixed(2)}]
                            </span>
                            <span className="text-[#ba3d2c] dark:text-[#ebdb78]">
                              LW[{lWri[0].toFixed(2)}, {lWri[1].toFixed(2)}]
                            </span>
                            <span className="text-[#ba3d2c] dark:text-[#ebdb78]">
                              RW[{rWri[0].toFixed(2)}, {rWri[1].toFixed(2)}]
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Analysis Results */}
        {result && (
          <div className="space-y-3">
            {/* 2x2 Compact KPI Grid */}
            <div className="rounded-[16px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] p-3.5 grid grid-cols-2 gap-3">
              <div>
                <div className="text-[10.5px] font-medium text-[#65635e] dark:text-[#8e8c87]">
                  Model
                </div>
                <div className="mt-0.5 text-sm font-semibold">STG-NF · {result.model_source}</div>
              </div>

              <div>
                <div className="text-[10.5px] font-medium text-[#65635e] dark:text-[#8e8c87]">
                  Peak NLL · {lang === 'en' ? 'AI Score' : 'AI магадлал'}
                </div>
                <div className="mt-0.5 flex items-baseline gap-1.5">
                  <span className="font-mono-tabular text-lg font-semibold text-[#ba3d2c] dark:text-[#ed5145]">
                    {result.peak.nll.toFixed(4)}
                  </span>
                  <span className="font-mono-tabular text-[11px] font-semibold rounded-full bg-[#fef3f2] dark:bg-[#231211] border border-[#f5c2c0] dark:border-[#5e2926] px-2 py-0.5 text-[#ba3d2c] dark:text-[#ed5145]">
                    {Math.round(result.ai_probability * 100)}%
                  </span>
                </div>
              </div>

              <div>
                <div className="text-[10.5px] font-medium text-[#65635e] dark:text-[#8e8c87]">
                  {lang === 'en' ? 'Analyzed frames' : 'Шинжилсэн кадр'}
                </div>
                <div className="mt-0.5 font-mono-tabular text-sm font-semibold">
                  {result.pose_frames} / {result.sampled_frames}
                </div>
              </div>

              <div>
                <div className="text-[10.5px] font-medium text-[#65635e] dark:text-[#8e8c87]">
                  {lang === 'en' ? 'Detected person IDs' : 'Илэрсэн хүний ID'}
                </div>
                <div className="mt-0.5 font-mono-tabular text-sm font-semibold">
                  {result.people.length} · ±5с ({winStart.toFixed(1)}–{winEnd.toFixed(1)}с)
                </div>
              </div>
            </div>

            {/* Chart Card */}
            {chartGeom && (
              <div className="rounded-[16px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold">
                    {lang === 'en' ? 'Motion & Anomaly Timeline' : 'Хөдөлгөөний шинжилгээ'}
                  </h3>
                  <div className="inline-flex rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-0.5 text-[10.5px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setChartMetric('nll')}
                      className={`rounded-full px-2.5 py-0.5 transition-colors cursor-pointer ${
                        chartMetric === 'nll'
                          ? 'bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616]'
                          : 'text-[#65635e] dark:text-[#8e8c87]'
                      }`}
                    >
                      NLL
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartMetric('ai')}
                      className={`rounded-full px-2.5 py-0.5 transition-colors cursor-pointer ${
                        chartMetric === 'ai'
                          ? 'bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616]'
                          : 'text-[#65635e] dark:text-[#8e8c87]'
                      }`}
                    >
                      AI %
                    </button>
                  </div>
                </div>

                <svg viewBox={`0 0 ${chartGeom.w} ${chartGeom.h}`} className="w-full h-[170px]">
                  <rect
                    x={chartGeom.bandX1}
                    y={chartGeom.padT}
                    width={Math.max(4, chartGeom.bandX2 - chartGeom.bandX1)}
                    height={chartGeom.plotH}
                    className="fill-[#ed5145]/10 dark:fill-[#ed5145]/15"
                  />

                  {chartGeom.yTicks.map((tk, i) => (
                    <g key={i}>
                      <line
                        x1={38}
                        x2={chartGeom.w - 12}
                        y1={tk.y}
                        y2={tk.y}
                        className="stroke-[#e7e4de] dark:stroke-[#262523]"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={33}
                        y={tk.y + 3}
                        textAnchor="end"
                        className="fill-[#65635e] dark:fill-[#8e8c87] text-[9.5px] font-mono-tabular"
                      >
                        {tk.label}
                      </text>
                    </g>
                  ))}

                  {chartGeom.xTicks.map((xt, i) => (
                    <text
                      key={i}
                      x={xt.x}
                      y={chartGeom.h - 6}
                      textAnchor="middle"
                      className="fill-[#65635e] dark:fill-[#8e8c87] text-[9.5px] font-mono-tabular"
                    >
                      {xt.label}
                    </text>
                  ))}

                  <line
                    x1={chartGeom.peakX}
                    x2={chartGeom.peakX}
                    y1={chartGeom.padT}
                    y2={chartGeom.padT + chartGeom.plotH}
                    className="stroke-[#ba3d2c]/55 dark:stroke-[#ed5145]/55"
                    strokeDasharray="4 3"
                  />

                  <line
                    x1={chartGeom.playX}
                    x2={chartGeom.playX}
                    y1={chartGeom.padT}
                    y2={chartGeom.padT + chartGeom.plotH}
                    className="stroke-[#161616] dark:stroke-[#a5efd9]"
                    strokeWidth={1.5}
                  />

                  <path
                    d={chartGeom.linePath}
                    fill="none"
                    stroke="#4f94f8"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />

                  {chartGeom.coords.map((pt, idx) => {
                    const isPeakPt = Math.abs(pt.sec - activePeakSec) < 0.7;
                    return (
                      <g
                        key={idx}
                        className="cursor-pointer"
                        onClick={() => seekTo(pt.sec, false)}
                      >
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isPeakPt ? 4.8 : 3.2}
                          fill={isPeakPt ? '#ed5145' : '#4f94f8'}
                          stroke="#ffffff"
                          strokeWidth={1.2}
                        />
                        <title>
                          {`${pt.sec.toFixed(1)}s · ${pt.person_id} · NLL ${pt.nll.toFixed(3)} · AI ${pt.ai_pct}%`}
                        </title>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}

            {/* Per-Person Table + Behavioral Explanations */}
            <div className="rounded-[16px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#65635e] dark:text-[#a5efd9]" />
                  <h3 className="text-xs font-semibold">
                    {lang === 'en'
                      ? `Detected Subjects (${result.people.length})`
                      : `Хүн тус бүрийн шинжилгээ (${result.people.length})`}
                  </h3>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="border-b border-[#e7e4de] dark:border-[#262523] text-[#65635e] dark:text-[#8e8c87]">
                      <th className="py-1.5 pr-2 font-medium">ID</th>
                      <th className="py-1.5 pr-2 font-medium">
                        {lang === 'en' ? 'Time' : 'Хугацаа'}
                      </th>
                      <th className="py-1.5 pr-2 font-medium">NLL</th>
                      <th className="py-1.5 pr-2 font-medium">AI</th>
                      <th className="py-1.5 font-medium">
                        {lang === 'en' ? 'Risk' : 'Эрсдэл'}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.people.map((person: PersonAnalysisSummary) => {
                      const selected = selectedPersonId === person.person_id;
                      return (
                        <tr
                          key={person.person_id}
                          onClick={() => {
                            setSelectedPersonId(person.person_id);
                            seekTo(
                              Math.max(
                                0,
                                (person.peak_start_sec + person.peak_end_sec) * 0.5 - 1.5
                              ),
                              false
                            );
                          }}
                          className={`border-b border-[#e7e4de]/70 dark:border-[#262523]/70 cursor-pointer transition-colors ${
                            selected
                              ? 'bg-[#ffffff] dark:bg-[#111110]'
                              : 'hover:bg-[#ffffff]/60 dark:hover:bg-[#111110]/60'
                          }`}
                        >
                          <td className="py-2 pr-2 font-mono-tabular font-semibold">
                            {person.person_id}
                          </td>
                          <td className="py-2 pr-2 font-mono-tabular text-[#5e5c57] dark:text-[#bfbcb7]">
                            {person.peak_start_sec.toFixed(1)}–{person.peak_end_sec.toFixed(1)}с
                          </td>
                          <td
                            className={`py-2 pr-2 font-mono-tabular font-semibold ${
                              person.is_flagged ? 'text-[#ba3d2c] dark:text-[#ed5145]' : ''
                            }`}
                          >
                            {person.peak_nll.toFixed(3)}
                          </td>
                          <td className="py-2 pr-2 font-mono-tabular font-semibold">
                            {person.peak_ai_pct}%
                          </td>
                          <td className="py-2">
                            <RiskBadge risk={person.risk_level} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="space-y-2">
                {result.people.map((person) => {
                  const selected = selectedPersonId === person.person_id;
                  return (
                    <button
                      key={person.person_id}
                      type="button"
                      onClick={() => {
                        setSelectedPersonId(person.person_id);
                        seekTo(
                          Math.max(
                            0,
                            (person.peak_start_sec + person.peak_end_sec) * 0.5 - 1.5
                          ),
                          false
                        );
                      }}
                      className={`w-full text-left rounded-[12px] border p-2.5 space-y-1 transition-colors cursor-pointer ${
                        person.is_flagged
                          ? selected
                            ? 'border-[#ba3d2c] dark:border-[#ed5145] bg-[#fef3f2] dark:bg-[#231211]'
                            : 'border-[#f5c2c0] dark:border-[#5e2926] bg-[#fef3f2]/60 dark:bg-[#231211]/55'
                          : selected
                            ? 'border-[#161616] dark:border-[#a5efd9] bg-[#ffffff] dark:bg-[#111110]'
                            : 'border-[#e7e4de] dark:border-[#262523] bg-[#ffffff] dark:bg-[#111110]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {person.is_flagged ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-[#ba3d2c] dark:text-[#ed5145]" />
                          ) : (
                            <ShieldCheck className="w-3.5 h-3.5 text-[#237a4b] dark:text-[#5fb477]" />
                          )}
                          <span className="font-mono-tabular text-[11px] font-semibold">
                            {person.person_id} · AI {person.peak_ai_pct}%
                          </span>
                        </div>
                        <span className="font-mono-tabular text-[10px] text-[#65635e] dark:text-[#8e8c87]">
                          {person.frames_count} {lang === 'en' ? 'frames' : 'кадр'}
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-[#5e5c57] dark:text-[#bfbcb7]">
                        {lang === 'en' ? person.behavior_en : person.behavior_mn}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleSaveAsIncident}
                className="flex-1 rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 py-2.5 px-4 text-xs font-semibold transition-opacity cursor-pointer"
              >
                {lang === 'en' ? 'Create Alert & Inspect ±5s' : 'Анхааруулга үүсгэж шалгах'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const exportPayload = {
                    ...result,
                    frame_poses_count: Object.keys(result.frame_poses).length,
                  };
                  const url = URL.createObjectURL(
                    new Blob([JSON.stringify(exportPayload, null, 2)], {
                      type: 'application/json',
                    })
                  );
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `stg-nf-${file?.name || 'analysis'}.json`;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
                aria-label={lang === 'en' ? 'Export JSON' : 'JSON татах'}
                className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] py-2.5 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>JSON</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
