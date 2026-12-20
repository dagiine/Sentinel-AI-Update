import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Loader2, Sparkles, X } from 'lucide-react';
import { AlertItem, VideoClipItem } from '../data/mockData';
import { AiIncidentReport } from '../lib/aiReport';
import { trDisclaimer, trText, useLang } from '../lib/i18n';
import { AiReportCard } from './AiReportCard';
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
  aiReport?: AiIncidentReport | null;
  generatingReport?: boolean;
  reportError?: string | null;
  onGenerateReport?: (alert: AlertItem) => void;
  onDeleteReport?: (alertId: string) => void;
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
  aiReport = null,
  generatingReport = false,
  reportError = null,
  onGenerateReport,
  onDeleteReport,
}) => {
  const { lang } = useLang();
  const reportBoxRef = useRef<HTMLDivElement | null>(null);
  const prevReportIdRef = useRef<string | null>(null);

  useEffect(() => {
    const currentId = aiReport?.alert_id ?? null;
    if (open && currentId && currentId !== prevReportIdRef.current) {
      const timer = window.setTimeout(() => {
        reportBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 80);
      prevReportIdRef.current = currentId;
      return () => window.clearTimeout(timer);
    }
    if (!open || !currentId) {
      prevReportIdRef.current = null;
    }
  }, [open, aiReport?.alert_id]);

  if (!open || !alert || typeof document === 'undefined') return null;

  return createPortal(
    <div
      style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0 }}
      className="z-[9999] bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'en' ? 'Shoplifting Alert' : 'Шинэ анхааруулга'}
    >
      <div
        className={`w-full ${
          aiReport ? 'max-w-[640px]' : 'max-w-[560px]'
        } max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2.5rem)] overflow-y-auto rounded-[24px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 sm:p-5 space-y-3.5 shadow-2xl transition-all duration-200`}
      >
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
              className="p-1.5 rounded-full text-[#65635e] dark:text-[#8e8c87] hover:text-[#161616] dark:hover:text-[#efece6] hover:bg-[#f7f5f0] dark:hover:bg-[#1e1d1b] hover:scale-105 active:scale-95 transition-all duration-150 cursor-pointer"
              aria-label={lang === 'en' ? 'Close' : 'Хаах'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="bg-[#f7f5f0] dark:bg-[#161616] border border-[#e7e4de] dark:border-[#262523] rounded-[14px] p-3.5 text-xs text-[#5e5c57] dark:text-[#bfbcb7] space-y-2 leading-snug">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <div>
              <strong className="text-[#161616] dark:text-[#efece6]">
                {lang === 'en' ? 'Camera:' : 'Камер:'}
              </strong>{' '}
              {trText(alert.camera_name || `${alert.camera_id} — ${alert.camera_location}`, lang)}
            </div>
            <div>
              <strong className="text-[#161616] dark:text-[#efece6]">
                {lang === 'en' ? 'Flagged:' : 'Цаг:'}
              </strong>{' '}
              <span className="font-mono-tabular">{alert.timestamp}</span> ·{' '}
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

        {reportError && (
          <div className="flex items-start gap-2 rounded-[12px] border border-[#f5c2c0] bg-[#fef3f2] dark:border-[#5e2926] dark:bg-[#231211] px-3 py-2 text-xs text-[#b42318] dark:text-[#f89b94]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{reportError}</span>
          </div>
        )}

        {aiReport && (
          <div ref={reportBoxRef}>
            <AiReportCard
              report={aiReport}
              compact
              regenerating={generatingReport}
              onRegenerate={onGenerateReport ? () => onGenerateReport(alert) : undefined}
              onDelete={onDeleteReport ? () => onDeleteReport(alert.alert_id) : undefined}
            />
          </div>
        )}

        {!aiReport && (
          <div className="text-[11px] text-[#65635e] dark:text-[#8e8c87] bg-[#f7f5f0] dark:bg-[#161616] border border-[#e7e4de] dark:border-[#262523] rounded-[12px] px-3 py-2">
            {trDisclaimer(lang)}
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() => onInspect(alert.alert_id, alert.camera_id)}
            className="flex-1 min-w-[140px] rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:bg-[#2a2926] dark:hover:bg-white hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-[0.98] py-2.5 px-4 text-xs font-semibold transition-all duration-200 cursor-pointer"
          >
            {lang === 'en' ? 'Review Clip' : 'Бичлэг үзэж шалгах'}
          </button>

          {onGenerateReport && (
            <button
              type="button"
              disabled={generatingReport}
              onClick={() => onGenerateReport(alert)}
              className="flex-1 min-w-[145px] inline-flex items-center justify-center gap-1.5 rounded-full border border-[#161616]/25 dark:border-[#efece6]/30 bg-[#f7f5f0] dark:bg-[#1b1a18] hover:bg-[#ffffff] dark:hover:bg-[#262421] hover:border-[#161616] dark:hover:border-[#efece6] hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-[0.98] disabled:opacity-55 disabled:hover:translate-y-0 disabled:hover:shadow-none py-2.5 px-4 text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-all duration-200 cursor-pointer"
            >
              {generatingReport ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{lang === 'en' ? 'Creating...' : 'Үүсгэж байна...'}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {aiReport
                      ? lang === 'en'
                        ? 'Refresh AI Report'
                        : 'Тайлан шинэчлэх'
                      : lang === 'en'
                        ? 'AI Report'
                        : 'AI тайлан үүсгэх'}
                  </span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:bg-[#ffffff] dark:hover:bg-[#1f1e1c] hover:border-[#8e8c87] hover:-translate-y-0.5 hover:shadow-sm active:translate-y-0 active:scale-[0.98] py-2.5 px-5 text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-all duration-200 cursor-pointer"
          >
            {lang === 'en' ? 'Close' : 'Хаах'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
