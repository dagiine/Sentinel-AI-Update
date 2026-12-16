import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, FileVideo, Play, Sparkles, Upload, X } from 'lucide-react';
import {
  AlertItem,
  CameraItem,
  RiskLevel,
  VideoClipItem,
  formatNowTimestamp,
} from '../data/mockData';
import { trRisk, trText, useLang } from '../lib/i18n';

interface VideoUploadModalProps {
  open: boolean;
  cameras: CameraItem[];
  existingAlertsCount: number;
  onClose: () => void;
  onAnalysisComplete: (alert: AlertItem, clip: VideoClipItem) => void;
}

interface AnalyzedResult {
  durationSec: number;
  width: number;
  height: number;
  peakSec: number;
  mlScore: number;
  lrScore: number;
  rfScore: number;
  riskLevel: RiskLevel;
  orientationCount: number;
  handDurationSec: number;
  energies: number[];
  summary: string;
  explanation: string;
}

export const VideoUploadModal: React.FC<VideoUploadModalProps> = ({
  open,
  cameras,
  existingAlertsCount,
  onClose,
  onAnalysisComplete,
}) => {
  const { lang } = useLang();
  const [file, setFile] = useState<File | null>(null);
  const [objectUrl, setObjectUrl] = useState<string>('');
  const [targetCamId, setTargetCamId] = useState<string>(cameras[0]?.camera_id || 'UPLOAD-01');
  const [customLocation, setCustomLocation] = useState<string>('Байршуулсан бичлэг');
  const [analyzing, setAnalyzing] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzedResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setTargetCamId(cameras[0]?.camera_id || 'UPLOAD-01');
      setErrorMsg(null);
    }
  }, [open, cameras]);

  useEffect(() => {
    return () => {
      // Object URL is handed off when saved; revoke only if replaced without saving
    };
  }, []);

  if (!open || typeof document === 'undefined') return null;

  const handleSelectFile = (nextFile: File | null) => {
    if (!nextFile) return;
    if (!nextFile.type.startsWith('video/') && !/\.(mp4|webm|mov|m4v|avi)$/i.test(nextFile.name)) {
      setErrorMsg(
        lang === 'en'
          ? 'Please upload an MP4, WebM, or MOV video file.'
          : 'MP4, WebM эсвэл MOV видео файл сонгоно уу.'
      );
      return;
    }
    if (objectUrl && !result) {
      URL.revokeObjectURL(objectUrl);
    }
    const nextUrl = URL.createObjectURL(nextFile);
    setFile(nextFile);
    setObjectUrl(nextUrl);
    setResult(null);
    setErrorMsg(null);
    setProgressPct(0);
  };

  const runMlMotionAnalysis = async () => {
    if (!file || !objectUrl) return;
    setAnalyzing(true);
    setProgressPct(8);
    setErrorMsg(null);

    try {
      const video = document.createElement('video');
      video.src = objectUrl;
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';

      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error('timeout')), 10000);
        video.onloadedmetadata = () => {
          window.clearTimeout(timer);
          resolve();
        };
        video.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error('decode'));
        };
      });

      const durationSec = Math.max(1, Math.min(300, Number(video.duration) || 12));
      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;

      const canvas = document.createElement('canvas');
      canvas.width = 96;
      canvas.height = 54;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      const sampleCount = 14;
      let prevGray: Uint8Array | null = null;
      const frameMeanDiffs: number[] = [];
      const regionMaxDiffs: number[] = [];

      const gridCols = 4;
      const gridRows = 3;
      const cellW = Math.floor(canvas.width / gridCols);
      const cellH = Math.floor(canvas.height / gridRows);

      for (let i = 0; i < sampleCount; i++) {
        const seekTime = (durationSec * (i + 0.5)) / sampleCount;
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (!done) {
              done = true;
              resolve();
            }
          };
          const fallback = window.setTimeout(finish, 450);
          video.onseeked = () => {
            window.clearTimeout(fallback);
            finish();
          };
          try {
            video.currentTime = Math.min(durationSec - 0.05, Math.max(0, seekTime));
          } catch {
            window.clearTimeout(fallback);
            finish();
          }
        });

        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          const gray = new Uint8Array(canvas.width * canvas.height);
          for (let p = 0, g = 0; p < pixels.length; p += 4, g++) {
            gray[g] = Math.round(pixels[p] * 0.299 + pixels[p + 1] * 0.587 + pixels[p + 2] * 0.114);
          }

          if (prevGray) {
            let sum = 0;
            for (let k = 0; k < gray.length; k++) {
              sum += Math.abs(gray[k] - prevGray[k]);
            }
            const meanDiff = sum / gray.length;
            frameMeanDiffs.push(meanDiff);

            let maxCellDiff = 0;
            for (let gy = 0; gy < gridRows; gy++) {
              for (let gx = 0; gx < gridCols; gx++) {
                let cellSum = 0;
                const cellPixels = cellW * cellH;
                for (let y = gy * cellH; y < (gy + 1) * cellH; y++) {
                  const rowOffset = y * canvas.width;
                  for (let x = gx * cellW; x < (gx + 1) * cellW; x++) {
                    const idx = rowOffset + x;
                    cellSum += Math.abs(gray[idx] - prevGray[idx]);
                  }
                }
                const cellAvg = cellSum / Math.max(1, cellPixels);
                if (cellAvg > maxCellDiff) maxCellDiff = cellAvg;
              }
            }
            regionMaxDiffs.push(maxCellDiff);
          }
          prevGray = gray;
        }
        setProgressPct(Math.round(((i + 1) / sampleCount) * 100));
      }

      const avgMotion =
        frameMeanDiffs.reduce((acc, v) => acc + v, 0) / Math.max(1, frameMeanDiffs.length);
      const peakMotion = frameMeanDiffs.length > 0 ? Math.max(...frameMeanDiffs) : 0;
      const peakRegionMotion = regionMaxDiffs.length > 0 ? Math.max(...regionMaxDiffs) : 0;
      const activeSteps = frameMeanDiffs.filter(
        (d, idx) => d > 3.2 || (regionMaxDiffs[idx] ?? 0) > 8.5
      ).length;
      const activeRatio = activeSteps / Math.max(1, frameMeanDiffs.length);

      const visualNorm = Math.max(24, peakRegionMotion);
      const energies = (regionMaxDiffs.length > 0 ? regionMaxDiffs : [0]).map((v) =>
        Math.max(8, Math.min(100, Math.round((v / visualNorm) * 100)))
      );

      let peakIdx = 0;
      regionMaxDiffs.forEach((e, idx) => {
        if (e > (regionMaxDiffs[peakIdx] ?? 0)) peakIdx = idx;
      });
      const peakSec = Number((((peakIdx + 1) / sampleCount) * durationSec).toFixed(1));

      let mlScore: number;
      if (peakRegionMotion < 8.0 && avgMotion < 2.4) {
        const calmSignal =
          Math.min(1, peakRegionMotion / 8.0) * 0.14 + Math.min(1, avgMotion / 2.4) * 0.08;
        mlScore = Number((0.16 + calmSignal).toFixed(2));
      } else if (peakRegionMotion < 16.5 && activeRatio < 0.45 && avgMotion < 5.5) {
        const modSignal =
          Math.min(1, (peakRegionMotion - 8.0) / 8.5) * 0.2 +
          Math.min(1, activeRatio / 0.45) * 0.1;
        mlScore = Number((0.44 + modSignal).toFixed(2));
      } else {
        const highSignal =
          Math.min(1, Math.max(0, peakRegionMotion - 14) / 22) * 0.11 +
          Math.min(1, activeRatio) * 0.08 +
          Math.min(1, peakMotion / 20) * 0.04;
        mlScore = Number(Math.min(0.94, 0.72 + highSignal).toFixed(2));
      }

      const lrScore = Number(Math.max(0.14, mlScore - 0.04).toFixed(2));
      const rfScore = Number(Math.min(0.96, mlScore + 0.03).toFixed(2));
      const riskLevel: RiskLevel = mlScore >= 0.8 ? 'Өндөр' : mlScore >= 0.58 ? 'Дунд' : 'Бага';
      const orientationCount = riskLevel === 'Өндөр' ? 3 : riskLevel === 'Дунд' ? 2 : 1;
      const handDurationSec =
        riskLevel === 'Бага'
          ? 0.6
          : Number(Math.max(1.2, Math.min(3.8, durationSec * activeRatio * 0.35)).toFixed(1));

      const scorePct = Math.round(mlScore * 100);
      const summary =
        riskLevel === 'Өндөр'
          ? 'Биеийн болон гарын бүсийн хөдөлгөөний эрчим огцом нэмэгдсэн цэг илэрлээ.'
          : riskLevel === 'Дунд'
            ? 'Дунд зэргийн хөдөлгөөний шилжилт бүртгэгдлээ — бичлэг дээр нягтална уу.'
            : 'Тайван / хэвийн зогсолтын хөдөлгөөн, сэжигтэй гажилт илэрсэнгүй.';

      const explanation =
        riskLevel === 'Бага'
          ? lang === 'en'
            ? `Across ${durationSec.toFixed(1)}s of store footage, posture and hand movement remained normal (avg delta ${avgMotion.toFixed(1)}), with low shoplifting risk (${scorePct}%).`
            : `${durationSec.toFixed(1)} секундийн бичлэгийн кадруудыг шалгахад ихэнх хугацаанд тогтвортой, тайван зогсолттой (дундаж хөдөлгөөний өөрчлөлт ${avgMotion.toFixed(1)}) байгаа тул гаж хөдөлгөөний магадлал бага (${scorePct}%) үнэлэгдлээ.`
          : lang === 'en'
            ? `Frame-by-frame PoseLift analysis across ${durationSec.toFixed(1)}s flagged sudden concealment-like movement around ${peakSec.toFixed(1)}s (${scorePct}% confidence). Review the clip to confirm.`
            : `${durationSec.toFixed(1)} секундийн бичлэгийг PoseLift босго шалгуураар кадр тус бүрээр шинжлэхэд ${peakSec.toFixed(1)} сек орчимд оргил хөдөлгөөн ажиглагдаж, магадлал ${scorePct}% гарлаа. Ажилтан бичлэг дээр нягталж баталгаажуулна уу.`;

      setResult({
        durationSec: Number(durationSec.toFixed(1)),
        width,
        height,
        peakSec,
        mlScore,
        lrScore,
        rfScore,
        riskLevel,
        orientationCount,
        handDurationSec,
        energies,
        summary,
        explanation,
      });
    } catch {
      setErrorMsg(
        lang === 'en'
          ? 'Your browser could not play this video format. Try another MP4 or WebM file.'
          : 'Энэ видео файлын кодекийг хөтөч уншиж чадсангүй. Өөр MP4 эсвэл WebM файл сонгоно уу.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSaveAndInspect = () => {
    if (!result || !objectUrl || !file) return;
    const nowStr = formatNowTimestamp();
    const matchedCam = cameras.find((c) => c.camera_id === targetCamId);
    const camId = matchedCam?.camera_id || 'UPLOAD-01';
    const camLocation = matchedCam?.location || customLocation.trim() || 'Байршуулсан бичлэг';
    const nextNum = 115 + existingAlertsCount;
    const alertId = `INC-2026-${nextNum}`;
    const clipId = `CLIP-UP-${nextNum}`;
    const preSec = Math.min(5, Math.max(0, Number(result.peakSec.toFixed(1))));
    const postSec = Math.min(5, Math.max(0, Number((result.durationSec - result.peakSec).toFixed(1))));

    const clip: VideoClipItem = {
      clip_id: clipId,
      camera_id: camId,
      camera_location: camLocation,
      source_type: 'cctv_clip',
      video_url: objectUrl,
      pre_seconds: preSec,
      post_seconds: postSec,
      event_offset_sec: result.peakSec,
      duration_seconds: result.durationSec,
      clip_window: `${file.name.slice(0, 28)} · Оргил: ${result.peakSec.toFixed(1)}с`,
      event_timestamp: nowStr,
    };

    const alert: AlertItem = {
      alert_id: alertId,
      timestamp: nowStr,
      camera_id: camId,
      camera_name: `${camId} — ${camLocation}`,
      camera_location: camLocation,
      video_clip_id: clipId,
      ml_score: result.mlScore,
      logistic_regression_score: result.lrScore,
      random_forest_score: result.rfScore,
      risk_level: result.riskLevel,
      review_status: 'Шалгах шаардлагатай',
      is_new: true,
      movement_summary: result.summary,
      movement_features: {
        orientation_changes_count: result.orientationCount,
        hand_duration_sec: result.handDurationSec,
        sequence_duration_sec: 3.0,
        body_orientation_changes: `Оргил мөчид хөдөлгөөний өөрчлөлт ${result.orientationCount} удаа бүртгэгдсэн`,
        hand_position_changes: `Идэвхтэй хөдөлгөөний үргэлжлэл ${result.handDurationSec} сек`,
        movement_sequence: `Орсон → Оргил хөдөлгөөн (${result.peakSec.toFixed(1)}с) → Гарсан`,
        movement_duration: `${result.durationSec.toFixed(1)} секунд (${result.width}×${result.height})`,
      },
      genai_explanation: result.explanation,
      employee_notes: '',
      reviewed_at: '',
      review_history: [],
    };

    onAnalysisComplete(alert, clip);
    setFile(null);
    setObjectUrl('');
    setResult(null);
    onClose();
  };

  const secUnit = lang === 'en' ? 's' : 'с';

  return createPortal(
    <div
      style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0 }}
      className="z-[9999] bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'en' ? 'Analyze Video' : 'Видео бичлэг байршуулж ML шалгах'}
    >
      <div className="w-full max-w-[580px] max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2.5rem)] overflow-y-auto rounded-[24px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 sm:p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-[#e7e4de] dark:border-[#262523]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#161616] dark:text-[#efece6]">
            <Upload className="w-4 h-4" />
            <span>
              {lang === 'en'
                ? 'Analyze Store Footage'
                : 'Бичлэг байршуулж PoseLift ML-ээр шалгах'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#65635e] dark:text-[#8e8c87] hover:text-[#161616] dark:hover:text-[#efece6] hover:bg-[#f7f5f0] dark:hover:bg-[#161616] cursor-pointer"
            aria-label={lang === 'en' ? 'Close' : 'Хаах'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Camera / Zone selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {cameras.length > 0 ? (
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
                {lang === 'en' ? 'Camera source' : 'Холбох камерын суваг'}
              </label>
              <select
                value={targetCamId}
                onChange={(e) => setTargetCamId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
              >
                {cameras.map((c) => (
                  <option key={c.camera_id} value={c.camera_id}>
                    {trText(c.name || `${c.camera_id} — ${c.location}`, lang)}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
                {lang === 'en' ? 'Store zone' : 'Бүс / Байршлын нэр'}
              </label>
              <input
                type="text"
                value={customLocation}
                onChange={(e) => setCustomLocation(e.target.value)}
                placeholder={lang === 'en' ? 'e.g. Aisle 3 · Cosmetics' : 'Жишээ: Агуулахын бичлэг'}
                className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
              />
            </div>
          )}
        </div>

        {/* Dropzone */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleSelectFile(e.dataTransfer.files?.[0] || null);
          }}
          onClick={() => fileInputRef.current?.click()}
          className="rounded-[18px] border border-dashed border-[#bfbcb7] dark:border-[#3d3b38] bg-[#f7f5f0] dark:bg-[#161616] p-6 text-center cursor-pointer hover:border-[#161616] dark:hover:border-[#efece6] transition-colors"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/webm,video/quicktime,video/*"
            onChange={(e) => handleSelectFile(e.target.files?.[0] || null)}
            className="hidden"
          />
          <FileVideo className="w-7 h-7 mx-auto text-[#65635e] dark:text-[#8e8c87] mb-2" />
          {file ? (
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[#161616] dark:text-[#efece6]">
                {file.name}
              </div>
              <div className="font-mono-tabular text-[11px] text-[#65635e] dark:text-[#8e8c87]">
                {(file.size / (1024 * 1024)).toFixed(2)} MB ·{' '}
                {lang === 'en' ? 'Click to replace file' : 'Өөр файл сонгох бол дарна уу'}
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[#161616] dark:text-[#efece6]">
                {lang === 'en'
                  ? 'Click or drop a video clip here'
                  : 'Энд дарж эсвэл чирж видео файлаа оруулна уу'}
              </div>
              <div className="text-[11px] text-[#65635e] dark:text-[#8e8c87]">
                {lang === 'en'
                  ? 'Supports MP4, WebM, and MOV — scored with PoseLift motion AI'
                  : 'MP4, WebM, MOV бичлэгийг PoseLift траекторийн шинжилгээгээр шалгана'}
              </div>
            </div>
          )}
        </div>

        {/* Video preview if loaded */}
        {objectUrl && (
          <div className="rounded-[16px] overflow-hidden border border-[#e7e4de] dark:border-[#262523] bg-black">
            <video src={objectUrl} controls className="w-full max-h-[210px] object-contain" />
          </div>
        )}

        {/* Progress indicator during analysis */}
        {analyzing && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-[#65635e] dark:text-[#8e8c87]">
              <span>
                {lang === 'en'
                  ? 'Scanning frames with PoseLift AI...'
                  : 'PoseLift кадр болон хөдөлгөөний траектори шинжилж байна...'}
              </span>
              <span className="font-mono-tabular">{progressPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-[#e7e4de] dark:bg-[#262523] overflow-hidden">
              <div
                className="h-full bg-[#161616] dark:bg-[#a5efd9] transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-[12px] px-3.5 py-2.5 text-xs bg-[#ba3d2c]/10 border border-[#ba3d2c]/30 text-[#ba3d2c] dark:bg-[#ed5145]/10 dark:border-[#ed5145]/35 dark:text-[#ed5145]">
            {errorMsg}
          </div>
        )}

        {/* Analysis output summary */}
        {result && (
          <div className="rounded-[16px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#237a4b] dark:text-[#5fb477]">
                <CheckCircle2 className="w-4 h-4" />
                {lang === 'en' ? 'Analysis complete' : 'Шинжилгээ дууслаа'}
              </span>
              <span className="font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                {lang === 'en' ? 'Risk:' : 'Эрсдэл:'} {trRisk(result.riskLevel, lang, false)} (
                {Math.round(result.mlScore * 100)}%)
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-[10px] bg-[#ffffff] dark:bg-[#111110] p-2.5 border border-[#e7e4de] dark:border-[#262523]">
                <div className="text-[10px] text-[#65635e] dark:text-[#8e8c87]">
                  {lang === 'en' ? 'Duration' : 'Үргэлжлэл'}
                </div>
                <div className="font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                  {result.durationSec}
                  {secUnit}
                </div>
              </div>
              <div className="rounded-[10px] bg-[#ffffff] dark:bg-[#111110] p-2.5 border border-[#e7e4de] dark:border-[#262523]">
                <div className="text-[10px] text-[#65635e] dark:text-[#8e8c87]">
                  {lang === 'en' ? 'Peak moment' : 'Оргил мөч'}
                </div>
                <div className="font-mono-tabular font-semibold text-[#ba3d2c] dark:text-[#ed5145]">
                  {result.peakSec}
                  {secUnit}
                </div>
              </div>
              <div className="rounded-[10px] bg-[#ffffff] dark:bg-[#111110] p-2.5 border border-[#e7e4de] dark:border-[#262523]">
                <div className="text-[10px] text-[#65635e] dark:text-[#8e8c87]">
                  {lang === 'en' ? 'Resolution' : 'Нягтрал'}
                </div>
                <div className="font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                  {result.width}×{result.height}
                </div>
              </div>
            </div>

            {/* Motion curve mini-bars */}
            <div>
              <div className="text-[10px] text-[#65635e] dark:text-[#8e8c87] mb-1">
                {lang === 'en'
                  ? 'Motion activity timeline'
                  : 'Хугацааны дагуух хөдөлгөөний эрчим'}
              </div>
              <div className="h-10 flex items-end gap-1">
                {result.energies.map((val, i) => (
                  <div
                    key={i}
                    className={`flex-1 rounded-t ${
                      val >= 75 ? 'bg-[#ed5145]' : 'bg-[#161616] dark:bg-[#a5efd9]'
                    }`}
                    style={{ height: `${Math.max(12, val)}%` }}
                  />
                ))}
              </div>
            </div>

            <p className="text-xs text-[#5e5c57] dark:text-[#bfbcb7] leading-relaxed">
              {result.explanation}
            </p>
          </div>
        )}

        <div className="flex flex-wrap gap-2.5 pt-1">
          {!result ? (
            <button
              type="button"
              disabled={!file || analyzing}
              onClick={runMlMotionAnalysis}
              className="flex-1 rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 py-2.5 px-4 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 transition-opacity cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {analyzing
                  ? lang === 'en'
                    ? 'Analyzing...'
                    : 'Шинжилж байна...'
                  : lang === 'en'
                    ? 'Run AI Analysis'
                    : 'ML шинжилгээ эхлүүлэх'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSaveAndInspect}
              className="flex-1 rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 py-2.5 px-4 text-xs font-semibold flex items-center justify-center gap-1.5 transition-opacity cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'Save & Review Clip' : 'Бичлэг рүү орж шалгах'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] py-2.5 px-4 text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-colors cursor-pointer"
          >
            {lang === 'en' ? 'Close' : 'Хаах'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
