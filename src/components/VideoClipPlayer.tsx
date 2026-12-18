import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Pause, Play, RotateCcw, VideoOff } from 'lucide-react';
import { AlertItem, VideoClipItem } from '../data/mockData';
import { trText, useLang } from '../lib/i18n';
import { drawTrackedPosesOverlay, type TrackedPoseFrame } from '../lib/poseEstimatorBrowser';
import { SimulatedVideoCanvas } from './SimulatedVideoCanvas';

interface VideoClipPlayerProps {
  alert: AlertItem;
  videoClip?: VideoClipItem;
  scrubSec: number;
  playing: boolean;
  compact?: boolean;
  isLoadingClip?: boolean;
  onTogglePlay?: () => void;
  onReset?: () => void;
  onScrubChange?: (sec: number) => void;
}

export const VideoClipPlayer: React.FC<VideoClipPlayerProps> = ({
  alert,
  videoClip,
  scrubSec,
  playing,
  compact = false,
  isLoadingClip = false,
  onTogglePlay,
  onReset,
  onScrubChange,
}) => {
  const { lang } = useLang();
  const camLabel = `${alert.camera_id} — ${trText(alert.camera_location, lang)}`;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const skeletonCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [localVideoTime, setLocalVideoTime] = useState(scrubSec);

  const hasPoseData = Boolean(
    videoClip?.source_type === 'cctv_clip' &&
      videoClip.frame_poses &&
      Object.keys(videoClip.frame_poses).length > 0 &&
      videoClip.sample_fps
  );

  // Synchronize real uploaded HTML5 <video> with external play/scrub controls
  useEffect(() => {
    if (videoClip?.source_type !== 'cctv_clip' || !videoRef.current) return;
    const vid = videoRef.current;
    if (playing) {
      if (vid.paused) {
        void vid.play().catch(() => undefined);
      }
    } else if (!vid.paused) {
      vid.pause();
    }
  }, [playing, videoClip?.source_type]);

  useEffect(() => {
    if (videoClip?.source_type !== 'cctv_clip' || !videoRef.current) return;
    const vid = videoRef.current;
    if (Math.abs(vid.currentTime - scrubSec) > 0.35) {
      const clamped = Math.max(0, Math.min(vid.duration || scrubSec, scrubSec));
      vid.currentTime = clamped;
      setLocalVideoTime(clamped);
    }
  }, [scrubSec, videoClip?.source_type]);

  // Smooth rAF time sync while playing uploaded video so skeletons stay locked to frames
  useEffect(() => {
    if (!hasPoseData || !playing) return;
    const vid = videoRef.current;
    if (!vid) return;
    let raf = 0;
    const tick = () => {
      setLocalVideoTime(vid.currentTime);
      if (!vid.paused && !vid.ended) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [hasPoseData, playing]);

  const currentFramePoses: TrackedPoseFrame[] = useMemo(() => {
    if (!hasPoseData || !videoClip?.frame_poses || !videoClip.sample_fps) return [];
    const targetIdx = Math.max(0, Math.round(localVideoTime * videoClip.sample_fps));
    for (let delta = 0; delta <= 2; delta++) {
      const fwd = videoClip.frame_poses[targetIdx + delta];
      if (fwd?.length) return fwd;
      if (delta > 0) {
        const bwd = videoClip.frame_poses[targetIdx - delta];
        if (bwd?.length) return bwd;
      }
    }
    return [];
  }, [hasPoseData, localVideoTime, videoClip?.frame_poses, videoClip?.sample_fps]);

  useEffect(() => {
    const canvas = skeletonCanvasRef.current;
    const vid = videoRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (!hasPoseData || !showSkeleton) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const w = vid?.videoWidth || 856;
    const h = vid?.videoHeight || 480;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    drawTrackedPosesOverlay(ctx, canvas.width, canvas.height, currentFramePoses, {
      flaggedPersonIds: new Set(videoClip?.flagged_person_ids || []),
      showCoordinates: false,
      compact: true,
      personAiPctMap: videoClip?.person_ai_pct_map,
    });
  }, [
    hasPoseData,
    showSkeleton,
    currentFramePoses,
    videoClip?.flagged_person_ids,
    videoClip?.person_ai_pct_map,
  ]);

  const secUnit = lang === 'en' ? 's' : 'с';

  if (isLoadingClip && (!videoClip || (!videoClip.live_frames?.length && !videoClip.video_url))) {
    return (
      <div className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] overflow-hidden">
        <div className="bg-[#f7f5f0] dark:bg-[#161616] border-b border-[#e7e4de] dark:border-[#262523] px-3.5 py-2.5 text-xs font-semibold flex justify-between text-[#161616] dark:text-[#efece6]">
          <span>{camLabel}</span>
          <span className="text-[#65635e] dark:text-[#a5efd9] font-mono-tabular">
            {lang === 'en' ? 'Loading clip…' : 'Бичлэг ачаалж байна…'}
          </span>
        </div>
        <div
          className={`bg-[#141412] flex flex-col items-center justify-center gap-2 p-6 text-center ${
            compact ? 'min-h-[165px]' : 'min-h-[240px]'
          }`}
        >
          <div className="h-5 w-5 rounded-full border-2 border-[#a5efd9]/40 border-t-[#a5efd9] animate-spin" />
          <div className="text-xs font-medium text-[#efece6]">
            {lang === 'en'
              ? 'Loading saved footage from cloud…'
              : 'Хадгалсан бичлэгийг Firebase-аас ачаалж байна…'}
          </div>
        </div>
      </div>
    );
  }

  if (!videoClip || videoClip.source_type === 'unavailable') {
    return (
      <div className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] overflow-hidden">
        <div className="bg-[#f7f5f0] dark:bg-[#161616] border-b border-[#e7e4de] dark:border-[#262523] px-3.5 py-2.5 text-xs font-semibold flex justify-between text-[#161616] dark:text-[#efece6]">
          <span>{camLabel}</span>
          <span className="text-[#ba3d2c] dark:text-[#ed5145] font-mono-tabular">
            {lang === 'en' ? 'Clip unavailable' : 'Бичлэг олдсонгүй'}
          </span>
        </div>
        <div
          className={`bg-[#141412] flex flex-col justify-between p-4 text-center ${
            compact ? 'min-h-[165px]' : 'min-h-[240px]'
          }`}
        >
          <div className="flex justify-between font-mono-tabular text-[11px] text-[#bfbcb7]">
            <span>{alert.alert_id}</span>
            <span>{alert.timestamp}</span>
          </div>
          <div className="py-3">
            <VideoOff className="w-6 h-6 text-[#bfbcb7] mx-auto mb-1.5" />
            <div className="text-xs font-semibold text-[#efece6]">
              {lang === 'en' ? 'No footage recorded' : 'Бичлэгийн эх үүсвэр байхгүй'}
            </div>
            <div className="text-[11px] text-[#bfbcb7] mt-1">
              {videoClip?.clip_window
                ? trText(videoClip.clip_window, lang)
                : lang === 'en'
                  ? 'No camera recording is available for this timestamp.'
                  : 'Тухайн хугацааны камерын бичлэг холбогдоогүй байна.'}
            </div>
          </div>
          <div className="flex justify-between font-mono-tabular text-[10px] text-[#8e8c87]">
            <span>{lang === 'en' ? 'Real footage only' : 'Зохиомол бичлэг үүсгэхгүй'}</span>
            <span>{alert.camera_id}</span>
          </div>
        </div>
      </div>
    );
  }

  if ((videoClip.live_frames?.length || videoClip.snapshot_url) && !videoClip.video_url) {
    const dur = videoClip.duration_seconds || 10.0;
    const frames =
      videoClip.live_frames && videoClip.live_frames.length > 0
        ? videoClip.live_frames
        : videoClip.snapshot_url
          ? [videoClip.snapshot_url]
          : [];
    const eventIdx = Math.max(
      0,
      Math.min(frames.length - 1, videoClip.event_frame_index ?? frames.length - 1)
    );
    const eventSec = Math.max(0.1, videoClip.event_offset_sec || videoClip.pre_seconds || 5.0);
    let frameIdx = 0;
    if (frames.length > 1) {
      if (scrubSec <= eventSec) {
        const ratio = Math.max(0, Math.min(1, scrubSec / eventSec));
        frameIdx = Math.round(ratio * eventIdx);
      } else {
        const postCount = Math.max(0, frames.length - 1 - eventIdx);
        const postDur = Math.max(0.1, dur - eventSec);
        const ratio = Math.max(0, Math.min(1, (scrubSec - eventSec) / postDur));
        frameIdx = eventIdx + Math.round(ratio * postCount);
      }
      frameIdx = Math.max(0, Math.min(frames.length - 1, frameIdx));
    }
    const currentSrc = frames[frameIdx] || videoClip.snapshot_url || '';
    const pct = Math.max(0, Math.min(100, Math.round((scrubSec / dur) * 100)));
    const eventPct = Math.max(5, Math.min(95, Math.round((videoClip.event_offset_sec / dur) * 100)));
    const phase =
      scrubSec < videoClip.pre_seconds
        ? lang === 'en'
          ? `Before (-${Math.max(0, videoClip.pre_seconds - scrubSec).toFixed(1)}s)`
          : `Өмнөх агшин (-${Math.max(0, videoClip.pre_seconds - scrubSec).toFixed(1)}с)`
        : scrubSec <= videoClip.pre_seconds + 2.0
          ? lang === 'en'
            ? 'Flagged moment'
            : 'Илрүүлэлтийн мөч'
          : lang === 'en'
            ? `After (+${(scrubSec - videoClip.pre_seconds - 2.0).toFixed(1)}s)`
            : `Дараах агшин (+${(scrubSec - videoClip.pre_seconds - 2.0).toFixed(1)}с)`;

    return (
      <div className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] overflow-hidden">
        <div className="bg-[#f7f5f0] dark:bg-[#161616] border-b border-[#e7e4de] dark:border-[#262523] px-3.5 py-2.5 text-xs font-semibold flex justify-between items-center gap-2 text-[#161616] dark:text-[#efece6]">
          <span className="flex items-center gap-2 truncate">
            <span>{camLabel}</span>
            <span className="text-[11px] font-mono-tabular text-[#65635e] dark:text-[#a5efd9]">
              {alert.camera_id === 'CAM-MOBILE'
                ? lang === 'en'
                  ? `Phone clip (${frames.length} frames)`
                  : `Утасны шууд бичлэг (${frames.length} кадр)`
                : lang === 'en'
                  ? `Live camera clip (${frames.length} frames)`
                  : `Шууд камерын бичлэг (${frames.length} кадр)`}
            </span>
          </span>
          <span className="text-[11px] font-mono-tabular text-[#65635e] dark:text-[#8e8c87] shrink-0">
            {lang === 'en' ? (playing ? 'Playing' : 'Paused') : playing ? 'Тоглуулж байна' : 'Зогссон'}
          </span>
        </div>

        <div className="relative bg-[#121210] border-b border-[#e7e4de] dark:border-[#262523] aspect-video overflow-hidden">
          {currentSrc && (
            <img
              src={currentSrc}
              alt={lang === 'en' ? `${camLabel} clip` : `${camLabel} бичлэг`}
              className="w-full h-full object-cover"
            />
          )}
          <div className="pointer-events-none absolute top-3 left-3 rounded-full bg-[#ed5145]/90 px-3 py-1 font-mono-tabular text-[11px] font-semibold text-white">
            {phase} · {lang === 'en' ? 'Confidence' : 'AI'} {Math.round(alert.ml_score * 100)}%
          </div>
          <div className="pointer-events-none absolute inset-x-3 bottom-2.5 z-10 space-y-1.5 bg-black/55 backdrop-blur-sm rounded-[12px] px-3 py-2">
            <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#efece6]">
              <span>{phase}</span>
              <span className="text-[#a5efd9]">
                {scrubSec.toFixed(1)}
                {secUnit} / {dur.toFixed(1)}
                {secUnit}
              </span>
            </div>
            <div className="relative h-1.5 bg-[#302f2f]/80 rounded-full overflow-hidden">
              <div className="h-full bg-[#efece6]" style={{ width: `${pct}%` }} />
              <div
                className="absolute top-0 bottom-0 w-1 bg-[#ed5145]"
                style={{ left: `${eventPct}%` }}
                title={lang === 'en' ? 'Flagged moment' : 'Илэрсэн мөч'}
              />
            </div>
          </div>
        </div>

        {onTogglePlay && onReset && onScrubChange && (
          <div className="p-3 bg-[#f7f5f0] dark:bg-[#161616] flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onTogglePlay}
              className="px-4 py-1.5 rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 text-xs font-semibold flex items-center gap-1.5 transition-opacity cursor-pointer"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {lang === 'en' ? (playing ? 'Pause' : 'Play') : playing ? 'Түр зогсоох' : 'Тоглуулах'}
            </button>
            <button
              type="button"
              onClick={onReset}
              className="px-3 py-1.5 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] hover:border-[#8e8c87] text-xs font-medium text-[#161616] dark:text-[#efece6] flex items-center gap-1 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              -{videoClip.pre_seconds}
              {secUnit}
            </button>
            <button
              type="button"
              onClick={() => onScrubChange(videoClip.event_offset_sec)}
              className="px-3 py-1.5 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] hover:border-[#8e8c87] text-xs font-medium text-[#161616] dark:text-[#efece6] transition-colors cursor-pointer"
            >
              {lang === 'en' ? 'Jump to Flag' : 'Илрүүлэлтийн мөч'}
            </button>
            <input
              type="range"
              min={0}
              max={dur}
              step={0.2}
              value={Math.min(scrubSec, dur)}
              onChange={(e) => onScrubChange(Number(e.target.value))}
              aria-label={lang === 'en' ? 'Scrub phone video time' : 'Утасны бичлэгийн цаг гүйлгэх'}
              className="flex-1 accent-[#161616] dark:accent-[#efece6] cursor-pointer"
            />
          </div>
        )}
      </div>
    );
  }

  if (videoClip.source_type === 'cctv_clip' && videoClip.video_url) {
    const dur = videoClip.duration_seconds || 13.0;
    const inPeakWindow = Math.abs(scrubSec - videoClip.event_offset_sec) <= 1.8;
    return (
      <div className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] overflow-hidden">
        <div className="bg-[#f7f5f0] dark:bg-[#161616] border-b border-[#e7e4de] dark:border-[#262523] px-3.5 py-2.5 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 text-[#161616] dark:text-[#efece6]">
          <span className="truncate">
            {camLabel} · {lang === 'en' ? 'Uploaded Clip' : 'Байршуулсан бичлэг'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {hasPoseData && (
              <button
                type="button"
                onClick={() => setShowSkeleton((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold transition-colors cursor-pointer ${
                  showSkeleton
                    ? 'border-[#161616] dark:border-[#a5efd9] bg-[#161616] text-[#efece6] dark:bg-[#a5efd9]/15 dark:text-[#a5efd9]'
                    : 'border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] text-[#65635e] dark:text-[#8e8c87]'
                }`}
              >
                {showSkeleton ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                {lang === 'en' ? 'Skeleton' : 'Араг яс'}
              </button>
            )}
            <span className="font-mono-tabular text-[11px] text-[#65635e] dark:text-[#a5efd9]">
              {trText(videoClip.clip_window, lang)}
            </span>
          </div>
        </div>
        <div className="relative bg-black aspect-video overflow-hidden">
          <video
            ref={videoRef}
            src={videoClip.video_url}
            controls
            playsInline
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              setLocalVideoTime(t);
              if (onScrubChange) {
                onScrubChange(Number(t.toFixed(1)));
              }
            }}
            onSeeked={(e) => {
              const t = e.currentTarget.currentTime;
              setLocalVideoTime(t);
              if (onScrubChange) {
                onScrubChange(Number(t.toFixed(1)));
              }
            }}
            className="w-full h-full object-contain bg-black"
          />
          {hasPoseData && (
            <canvas
              ref={skeletonCanvasRef}
              className="pointer-events-none absolute inset-0 w-full h-full object-contain"
            />
          )}
          {inPeakWindow && (
            <div className="pointer-events-none absolute top-3 left-3 rounded-full bg-[#ed5145]/90 px-3 py-1 font-mono-tabular text-[11px] font-semibold text-white">
              {lang === 'en' ? 'Peak Activity' : 'Оргил хөдөлгөөн'} · {lang === 'en' ? 'Confidence' : 'AI'} {Math.round(alert.ml_score * 100)}%
            </div>
          )}
        </div>
        {onTogglePlay && onReset && onScrubChange && (
          <div className="p-3 bg-[#f7f5f0] dark:bg-[#161616] flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onTogglePlay}
              className="px-4 py-1.5 rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 text-xs font-semibold flex items-center gap-1.5 transition-opacity cursor-pointer"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {lang === 'en' ? (playing ? 'Pause' : 'Play') : playing ? 'Түр зогсоох' : 'Тоглуулах'}
            </button>
            <button
              type="button"
              onClick={() => onScrubChange(Math.max(0, Number((videoClip.event_offset_sec - 1.5).toFixed(1))))}
              className="px-3 py-1.5 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] hover:border-[#8e8c87] text-xs font-medium text-[#161616] dark:text-[#efece6] transition-colors cursor-pointer"
            >
              {lang === 'en' ? 'Jump to Peak' : 'Оргил мөч'} ({videoClip.event_offset_sec.toFixed(1)}
              {secUnit})
            </button>
            <input
              type="range"
              min={0}
              max={dur}
              step={0.1}
              value={Math.min(scrubSec, dur)}
              onChange={(e) => onScrubChange(Number(e.target.value))}
              aria-label={lang === 'en' ? 'Scrub uploaded video' : 'Байршуулсан видео цаг гүйлгэх'}
              className="flex-1 accent-[#161616] dark:accent-[#efece6] cursor-pointer"
            />
          </div>
        )}
      </div>
    );
  }

  const dur = videoClip.duration_seconds || 13.0;
  const pct = Math.max(0, Math.min(100, Math.round((scrubSec / dur) * 100)));
  const eventPct = Math.max(5, Math.min(95, Math.round((videoClip.event_offset_sec / dur) * 100)));
  const phase =
    scrubSec < videoClip.pre_seconds
      ? lang === 'en'
        ? `Before (-${Math.max(0, videoClip.pre_seconds - scrubSec).toFixed(1)}s)`
        : `Өмнөх агшин (-${Math.max(0, videoClip.pre_seconds - scrubSec).toFixed(1)}с)`
      : scrubSec <= videoClip.pre_seconds + 3.0
        ? lang === 'en'
          ? 'Flagged moment'
          : 'Илрүүлэлтийн мөч'
        : lang === 'en'
          ? `After (+${(scrubSec - videoClip.pre_seconds - 3.0).toFixed(1)}s)`
          : `Дараах агшин (+${(scrubSec - videoClip.pre_seconds - 3.0).toFixed(1)}с)`;

  return (
    <div className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] overflow-hidden">
      <div className="bg-[#f7f5f0] dark:bg-[#161616] border-b border-[#e7e4de] dark:border-[#262523] px-3.5 py-2.5 text-xs font-semibold flex justify-between items-center gap-2 text-[#161616] dark:text-[#efece6]">
        <span className="flex items-center gap-2 truncate">
          <span>{camLabel}</span>
          <span className="text-[11px] font-mono-tabular text-[#65635e] dark:text-[#a5efd9]">
            {videoClip.poselift_clip_id
              ? `PoseLift Test · ${videoClip.poselift_clip_id}`
              : lang === 'en'
                ? 'PoseLift Test'
                : 'PoseLift Test бичлэг'}
          </span>
        </span>
        <span className="text-[11px] font-mono-tabular text-[#65635e] dark:text-[#8e8c87] shrink-0">
          {lang === 'en' ? (playing ? 'Playing' : 'Paused') : playing ? 'Тоглуулж байна' : 'Зогссон'}
        </span>
      </div>

      <div
        className={`relative bg-[#121210] border-b border-[#e7e4de] dark:border-[#262523] overflow-hidden ${
          compact ? 'aspect-video' : 'aspect-video'
        }`}
      >
        <SimulatedVideoCanvas
          cameraId={alert.camera_id}
          poseliftClipId={videoClip.poselift_clip_id}
          mode="clip"
          isOnline
          scrubSec={scrubSec}
          durationSec={dur}
          mlScore={alert.ml_score}
          className="absolute inset-0"
        />

        <div className="pointer-events-none absolute inset-x-3 bottom-2.5 z-10 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#efece6]">
            <span>{phase}</span>
            <span className="text-[#a5efd9]">
              {scrubSec.toFixed(1)}
              {secUnit} / {dur.toFixed(1)}
              {secUnit}
            </span>
          </div>
          <div className="relative h-1.5 bg-[#302f2f]/80 rounded-full overflow-hidden">
            <div className="h-full bg-[#efece6]" style={{ width: `${pct}%` }} />
            <div
              className="absolute top-0 bottom-0 w-1 bg-[#ed5145]"
              style={{ left: `${eventPct}%` }}
              title={lang === 'en' ? 'Detected moment' : 'Илэрсэн мөч'}
            />
          </div>
        </div>
      </div>

      {onTogglePlay && onReset && onScrubChange && (
        <div className="p-3 bg-[#f7f5f0] dark:bg-[#161616] flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onTogglePlay}
            className="px-4 py-1.5 rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 text-xs font-semibold flex items-center gap-1.5 transition-opacity cursor-pointer"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {lang === 'en' ? (playing ? 'Pause' : 'Play') : playing ? 'Түр зогсоох' : 'Тоглуулах'}
          </button>
          <button
            type="button"
            onClick={onReset}
            className="px-3 py-1.5 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] hover:border-[#8e8c87] text-xs font-medium text-[#161616] dark:text-[#efece6] flex items-center gap-1 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            -{videoClip.pre_seconds}
            {secUnit}
          </button>
          <input
            type="range"
            min={0}
            max={dur}
            step={0.2}
            value={Math.min(scrubSec, dur)}
            onChange={(e) => onScrubChange(Number(e.target.value))}
            aria-label={lang === 'en' ? 'Scrub video clip time' : 'Видео бичлэгийн цаг гүйлгэх'}
            className="flex-1 accent-[#161616] dark:accent-[#efece6] cursor-pointer"
          />
        </div>
      )}
    </div>
  );
};
