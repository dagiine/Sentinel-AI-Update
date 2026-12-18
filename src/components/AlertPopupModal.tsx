import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { AlertItem, VideoClipItem } from '../data/mockData';
import { trDisclaimer, trText, useLang } from '../lib/i18n';
import { getRiskTextClass, RiskBadge } from './Badges';
import { VideoClipPlayer } from './VideoClipPlayer';

interface AlertPopupModalProps {
  open: boolean;
  alert: AlertItem | null;
  videoClip?: VideoClipItem;
  isLoadingClip?: boolean;
  scrubSec: number;
  playing: boolean;
  onTogglePlay: () => void;
  onReset: () => void;
  onScrubChange: (sec: number) => void;
  onInspect: (alertId: string, cameraId: string) => void;
  onClose: () => void;
}

export const AlertPopupModal: React.FC<AlertPopupModalProps> = ({
  open,
  alert,
  videoClip,
  isLoadingClip = false,
  scrubSec,
  playing,
  onTogglePlay,
  onReset,
  onScrubChange,
  onInspect,
  onClose,
}) => {
  const { lang } = useLang();

  if (!open || !alert || typeof document === 'undefined') return null;

  return createPortal(
    <div
      style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0 }}
      className="z-[9999] bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'en' ? 'Shoplifting Alert' : 'Шинэ анхааруулга'}
    >
      <div className="w-full max-w-[540px] max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2.5rem)] overflow-y-auto rounded-[24px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 sm:p-5 space-y-3.5 shadow-2xl">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#e7e4de] dark:border-[#262523]">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-semibold text-[#ba3d2c] dark:text-[#ed5145]">
              {lang === 'en' ? 'Shoplifting Alert' : 'Шинэ анхааруулга'}
            </span>
            <span className="font-mono-tabular text-xs font-semibold text-[#161616] dark:text-[#efece6]">
              {alert.alert_id}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <RiskBadge risk={alert.risk_level} />
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full text-[#65635e] dark:text-[#8e8c87] hover:text-[#161616] dark:hover:text-[#efece6] hover:bg-[#f7f5f0] dark:hover:bg-[#161616] cursor-pointer"
              aria-label={lang === 'en' ? 'Close' : 'Хаах'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="bg-[#f7f5f0] dark:bg-[#161616] border border-[#e7e4de] dark:border-[#262523] rounded-[14px] p-3.5 text-xs text-[#5e5c57] dark:text-[#bfbcb7] space-y-2 leading-snug">
          <div className="space-y-1">
            <div>
              <strong className="text-[#161616] dark:text-[#efece6]">
                {lang === 'en' ? 'Camera:' : 'Камер:'}
              </strong>{' '}
              {trText(alert.camera_name || `${alert.camera_id} — ${alert.camera_location}`, lang)}
            </div>
            <div>
              <strong className="text-[#161616] dark:text-[#efece6]">
                {lang === 'en' ? 'Flagged at:' : 'Илэрсэн цаг:'}
              </strong>{' '}
              <span className="font-mono-tabular">{alert.timestamp}</span> ·{' '}
              <strong className="text-[#161616] dark:text-[#efece6]">
                {lang === 'en' ? 'Confidence:' : 'AI үнэлгээ:'}
              </strong>{' '}
              <strong className={`font-mono-tabular ${getRiskTextClass(alert.risk_level)}`}>
                {Math.round(alert.ml_score * 100)}%
              </strong>
            </div>
          </div>
          <div className="pt-2 border-t border-[#e7e4de] dark:border-[#262523]">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#65635e] dark:text-[#8e8c87] mb-1">
              {lang === 'en' ? 'Summary' : 'Товч тайлбар'}
            </div>
            <p className="text-sm sm:text-[15px] font-medium leading-relaxed text-[#161616] dark:text-[#efece6]">
              {trText(alert.movement_summary, lang)}
            </p>
          </div>
        </div>

        <VideoClipPlayer
          alert={alert}
          videoClip={videoClip}
          isLoadingClip={isLoadingClip}
          scrubSec={scrubSec}
          playing={playing}
          compact
          onTogglePlay={onTogglePlay}
          onReset={onReset}
          onScrubChange={onScrubChange}
        />

        <div className="text-[11px] text-[#65635e] dark:text-[#8e8c87] bg-[#f7f5f0] dark:bg-[#161616] border border-[#e7e4de] dark:border-[#262523] rounded-[12px] px-3 py-2">
          {trDisclaimer(lang)}
        </div>

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => onInspect(alert.alert_id, alert.camera_id)}
            className="flex-1 rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 py-2.5 px-4 text-xs font-semibold transition-opacity cursor-pointer"
          >
            {lang === 'en' ? 'Review Clip' : 'Бичлэг үзэж шалгах'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] py-2.5 px-5 text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-colors cursor-pointer"
          >
            {lang === 'en' ? 'Close' : 'Хаах'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
