import React, { useEffect, useRef } from 'react';
import { Camera, Maximize2, Trash2, VideoOff } from 'lucide-react';
import { CameraItem } from '../data/mockData';
import { trCameraStatus, trText, useLang } from '../lib/i18n';
import { drawTrackedPosesOverlay, type TrackedPoseFrame } from '../lib/poseEstimatorBrowser';
import { SimulatedVideoCanvas } from './SimulatedVideoCanvas';

interface CameraCardProps {
  camera: CameraItem;
  isSelected?: boolean;
  hasActiveAlert?: boolean;
  large?: boolean;
  nowDisplay: string;
  liveStream?: MediaStream | null;
  liveFrameUrl?: string | null;
  livePoses?: TrackedPoseFrame[];
  liveFlaggedIds?: string[];
  livePersonAiMap?: Record<string, number>;
  isUsbWebcamActive?: boolean;
  onStartUsbCamera?: (cameraId: string) => void;
  onStopUsbCamera?: () => void;
  onOpenLarge?: (cameraId: string) => void;
  onDeleteRegistered?: (docId: string, cameraId: string) => void;
}

export const CameraCard: React.FC<CameraCardProps> = ({
  camera,
  isSelected = false,
  hasActiveAlert = false,
  large = false,
  nowDisplay,
  liveStream = null,
  liveFrameUrl = null,
  livePoses = [],
  liveFlaggedIds = [],
  livePersonAiMap = {},
  isUsbWebcamActive = false,
  onStartUsbCamera,
  onStopUsbCamera,
  onOpenLarge,
  onDeleteRegistered,
}) => {
  const { lang } = useLang();
  const isOnline = camera.status === 'Онлайн';
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const liveImgRef = useRef<HTMLImageElement | null>(null);
  const liveOverlayRef = useRef<HTMLCanvasElement | null>(null);

  const syncOverlayDimensions = () => {
    const canvas = liveOverlayRef.current;
    if (!canvas) return;
    const vid = liveVideoRef.current;
    const img = liveImgRef.current;
    const targetW =
      vid && vid.videoWidth > 0
        ? vid.videoWidth
        : img && img.naturalWidth > 0
          ? img.naturalWidth
          : 0;
    const targetH =
      vid && vid.videoHeight > 0
        ? vid.videoHeight
        : img && img.naturalHeight > 0
          ? img.naturalHeight
          : 0;
    if (targetW > 0 && targetH > 0 && (canvas.width !== targetW || canvas.height !== targetH)) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
  };

  useEffect(() => {
    if (liveVideoRef.current && liveStream) {
      liveVideoRef.current.srcObject = liveStream;
      void liveVideoRef.current.play().catch(() => undefined);
    }
  }, [liveStream]);

  useEffect(() => {
    const canvas = liveOverlayRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!liveStream && !liveFrameUrl) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    syncOverlayDimensions();

    drawTrackedPosesOverlay(ctx, canvas.width, canvas.height, livePoses, {
      flaggedPersonIds: new Set(liveFlaggedIds),
      personAiPctMap: livePersonAiMap,
      showCoordinates: true,
      compact: !large,
    });
  }, [livePoses, liveFlaggedIds, livePersonAiMap, liveStream, liveFrameUrl, large]);

  const borderClass =
    hasActiveAlert && isOnline
      ? 'border-[#ba3d2c]/60 dark:border-[#ed5145]/60'
      : isSelected
        ? 'border-[#161616] dark:border-[#efece6]'
        : 'border-[#d7d3ca] dark:border-[#302f2f]';

  const sourceLabel =
    camera.sourceType === 'webrtc'
      ? 'WebRTC'
      : camera.sourceType === 'usb'
        ? 'USB'
        : camera.isRegistered
          ? 'RTSP'
          : '';

  const primaryLivePose = livePoses[0];

  return (
    <article
      className={`rounded-[20px] overflow-hidden border bg-[#ffffff] dark:bg-[#111110] transition-all duration-300 hover:border-[#8e8c87] ${borderClass}`}
    >
      <header className="bg-[#f7f5f0] dark:bg-[#161616] border-b border-[#e7e4de] dark:border-[#262523] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
        <h3 className="font-semibold text-[#161616] dark:text-[#efece6] truncate">
          {trText(camera.name || `${camera.camera_id} — ${camera.location}`, lang)}
        </h3>
        <div className="flex items-center gap-2 shrink-0">
          {sourceLabel && (
            <span className="font-mono-tabular text-[10px] font-semibold text-[#65635e] dark:text-[#8e8c87]">
              {sourceLabel}
            </span>
          )}
          <span
            className={`font-mono-tabular text-[11px] font-semibold whitespace-nowrap ${
              isOnline ? 'text-[#237a4b] dark:text-[#5fb477]' : 'text-[#ba3d2c] dark:text-[#ed5145]'
            }`}
          >
            {trCameraStatus(camera.status, lang)}
          </span>
        </div>
      </header>

      <figure
        className={`relative aspect-video w-full overflow-hidden bg-[#121210] ${
          large ? 'min-h-[280px]' : ''
        }`}
      >
        {liveStream ? (
          <video
            ref={liveVideoRef}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={syncOverlayDimensions}
            onResize={syncOverlayDimensions}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : liveFrameUrl ? (
          <img
            ref={liveImgRef}
            src={liveFrameUrl}
            onLoad={syncOverlayDimensions}
            alt={lang === 'en' ? `${camera.camera_id} live feed` : `${camera.camera_id} шууд дүрс`}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : camera.sourceType === 'usb' && isOnline ? (
          <div className="relative z-10 h-full flex flex-col items-center justify-center text-center px-4 gap-2.5 bg-[#121210]">
            <Camera className="w-6 h-6 text-[#bfbcb7]" />
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-[#efece6]">
                {lang === 'en' ? 'Computer Camera Ready' : 'Компьютерийн камер бэлэн'}
              </div>
              <div className="text-[11px] text-[#bfbcb7]">
                {lang === 'en'
                  ? 'Click below to start live webcam streaming & Pose AI.'
                  : 'Доорх товчийг дарж шууд дүрс болон Pose AI шинжилгээг эхлүүлнэ үү.'}
              </div>
            </div>
            {onStartUsbCamera && (
              <button
                type="button"
                onClick={() => onStartUsbCamera(camera.camera_id)}
                className="rounded-full bg-[#efece6] text-[#161616] hover:opacity-90 px-4 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-opacity cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Start Camera' : 'Камер асаах'}</span>
              </button>
            )}
          </div>
        ) : (
          <SimulatedVideoCanvas
            cameraId={camera.camera_id}
            mode="live"
            isOnline={isOnline}
            hasAlert={hasActiveAlert}
            showCoordinates={large}
            className="absolute inset-0"
          />
        )}

        {(liveStream || liveFrameUrl) && (
          <canvas
            ref={liveOverlayRef}
            width={640}
            height={360}
            className="pointer-events-none absolute inset-0 z-[5] w-full h-full object-cover"
          />
        )}

        {(liveStream || liveFrameUrl) && (
          <div className="pointer-events-none absolute top-2.5 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-1 text-[10px] font-mono-tabular font-semibold text-[#5fb477]">
              <span className="w-2 h-2 rounded-full bg-[#ed5145] animate-pulse" />
              {lang === 'en' ? 'LIVE · POSE' : 'ШУУД · POSE'}{' '}
              {livePoses.length > 0 ? `(${livePoses.length})` : ''}
            </div>
            {primaryLivePose && (
              <div className="rounded-full bg-black/70 px-2.5 py-1 font-mono-tabular text-[9.5px] text-[#ebdb78] truncate max-w-[68%]">
                {primaryLivePose.person_id} · LW[{primaryLivePose.keypoints[9][0].toFixed(2)},
                {primaryLivePose.keypoints[9][1].toFixed(2)}] RW[
                {primaryLivePose.keypoints[10][0].toFixed(2)},
                {primaryLivePose.keypoints[10][1].toFixed(2)}]
              </div>
            )}
          </div>
        )}

        {!isOnline && !liveStream && !liveFrameUrl && (
          <div className="relative z-10 h-full flex flex-col items-center justify-center text-center px-3">
            <VideoOff className="w-5 h-5 text-[#bfbcb7] mb-1.5" />
            <div className="text-xs font-semibold text-[#efece6]">
              {lang === 'en' ? 'Offline' : 'Холболт тасарсан'}
            </div>
            <div className="text-[11px] text-[#bfbcb7] mt-0.5">
              {lang === 'en' ? 'Check camera power or network connection.' : 'Камерын холболтыг шалгана уу.'}
            </div>
          </div>
        )}

        <figcaption className="pointer-events-none absolute bottom-2.5 left-3 right-3 z-10 flex justify-between font-mono-tabular text-[10px] text-[#efece6]/85">
          <span>
            {camera.camera_id} · {trText(camera.location, lang)}
          </span>
          <span>
            {camera.resolution} · <time>{nowDisplay.slice(11)}</time>
          </span>
        </figcaption>
      </figure>

      <footer className="px-3.5 py-2.5 border-t border-[#e7e4de] dark:border-[#262523] text-xs flex items-center justify-between gap-2">
        <span className="text-[#65635e] dark:text-[#8e8c87] text-[11px]">
          {lang === 'en' ? 'Status:' : 'Төлөв:'}{' '}
          <strong
            className={`font-semibold ${
              !isOnline
                ? 'text-[#65635e] dark:text-[#8e8c87]'
                : hasActiveAlert
                  ? 'text-[#ba3d2c] dark:text-[#ed5145]'
                  : 'text-[#237a4b] dark:text-[#5fb477]'
            }`}
          >
            {!isOnline
              ? lang === 'en'
                ? 'Offline'
                : 'Холболт тасарсан'
              : hasActiveAlert
                ? lang === 'en'
                  ? 'Alert Active'
                  : 'Анхааруулгатай'
                : lang === 'en'
                  ? 'Normal'
                  : 'Хэвийн'}
          </strong>
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          {camera.sourceType === 'usb' && isOnline && !liveStream && onStartUsbCamera && (
            <button
              type="button"
              onClick={() => onStartUsbCamera(camera.camera_id)}
              className="inline-flex items-center gap-1 rounded-full border border-[#237a4b]/40 bg-[#237a4b]/10 dark:border-[#5fb477]/40 dark:bg-[#5fb477]/15 px-2.5 py-1 text-[11px] font-semibold text-[#237a4b] dark:text-[#5fb477] hover:opacity-85 transition-opacity whitespace-nowrap cursor-pointer"
            >
              <Camera className="w-3 h-3" />
              <span>{lang === 'en' ? 'Start' : 'Асаах'}</span>
            </button>
          )}
          {camera.sourceType === 'usb' && isUsbWebcamActive && liveStream && onStopUsbCamera && (
            <button
              type="button"
              onClick={onStopUsbCamera}
              className="inline-flex items-center gap-1 rounded-full border border-[#ba3d2c]/40 bg-[#ba3d2c]/10 dark:border-[#ed5145]/40 dark:bg-[#ed5145]/15 px-2.5 py-1 text-[11px] font-semibold text-[#ba3d2c] dark:text-[#ed5145] hover:opacity-85 transition-opacity whitespace-nowrap cursor-pointer"
            >
              <VideoOff className="w-3 h-3" />
              <span>{lang === 'en' ? 'Stop' : 'Зогсоох'}</span>
            </button>
          )}
          {camera.docId && onDeleteRegistered && (
            <button
              type="button"
              onClick={() => onDeleteRegistered(camera.docId!, camera.camera_id)}
              aria-label={lang === 'en' ? `Delete ${camera.camera_id}` : `${camera.camera_id} устгах`}
              className="inline-flex items-center justify-center rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#ba3d2c] hover:text-[#ba3d2c] dark:hover:text-[#ed5145] p-1.5 text-[#65635e] dark:text-[#8e8c87] transition-colors cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
          {onOpenLarge && (
            <button
              type="button"
              onClick={() => onOpenLarge(camera.camera_id)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] px-3 py-1 text-[11px] font-semibold text-[#161616] dark:text-[#efece6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
              {lang === 'en' ? 'Focus View' : 'Томруулах'}
            </button>
          )}
        </div>
      </footer>
    </article>
  );
};
