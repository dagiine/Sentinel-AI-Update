import React, { useEffect, useRef } from 'react';
import { Maximize2, Trash2, VideoOff } from 'lucide-react';
import { CameraItem } from '../data/mockData';
import { trCameraStatus, trText, useLang } from '../lib/i18n';
import { SimulatedVideoCanvas } from './SimulatedVideoCanvas';

interface CameraCardProps {
  camera: CameraItem;
  isSelected?: boolean;
  hasActiveAlert?: boolean;
  large?: boolean;
  nowDisplay: string;
  liveStream?: MediaStream | null;
  liveFrameUrl?: string | null;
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
  onOpenLarge,
  onDeleteRegistered,
}) => {
  const { lang } = useLang();
  const isOnline = camera.status === 'Онлайн';
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (liveVideoRef.current && liveStream) {
      liveVideoRef.current.srcObject = liveStream;
    }
  }, [liveStream]);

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

  return (
    <div
      className={`rounded-[20px] overflow-hidden border bg-[#ffffff] dark:bg-[#111110] transition-all duration-300 hover:border-[#8e8c87] ${borderClass}`}
    >
      <div className="bg-[#f7f5f0] dark:bg-[#161616] border-b border-[#e7e4de] dark:border-[#262523] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[#161616] dark:text-[#efece6] truncate">
          {trText(camera.name || `${camera.camera_id} — ${camera.location}`, lang)}
        </span>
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
      </div>

      <div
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
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : liveFrameUrl ? (
          <img
            src={liveFrameUrl}
            alt={lang === 'en' ? `${camera.camera_id} live feed` : `${camera.camera_id} шууд дүрс`}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <SimulatedVideoCanvas
            cameraId={camera.camera_id}
            mode="live"
            isOnline={isOnline}
            hasAlert={hasActiveAlert}
            className="absolute inset-0"
          />
        )}

        {(liveStream || liveFrameUrl) && (
          <div className="pointer-events-none absolute top-2.5 left-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-1 text-[10px] font-mono-tabular font-semibold text-[#5fb477]">
            <span className="w-2 h-2 rounded-full bg-[#ed5145] animate-pulse" />
            {lang === 'en' ? 'LIVE · PHONE' : 'ШУУД УТАС'}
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

        <div className="pointer-events-none absolute bottom-2.5 left-3 right-3 z-10 flex justify-between font-mono-tabular text-[10px] text-[#efece6]/85">
          <span>
            {camera.camera_id} · {trText(camera.location, lang)}
          </span>
          <span>
            {camera.resolution} · {nowDisplay.slice(11)}
          </span>
        </div>
      </div>

      <div className="px-3.5 py-2.5 border-t border-[#e7e4de] dark:border-[#262523] text-xs flex items-center justify-between gap-2">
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
      </div>
    </div>
  );
};
