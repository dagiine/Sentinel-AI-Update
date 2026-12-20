import React, { useEffect, useRef } from 'react';
import { AlertCircle, Loader2, Sparkles, Upload } from 'lucide-react';
import { AlertItem, ReviewStatus, VideoClipItem } from '../data/mockData';
import { AiIncidentReport } from '../lib/aiReport';
import { trDisclaimer, trReviewStatus, trText, useLang } from '../lib/i18n';
import { AiReportCard } from './AiReportCard';
import { getRiskTextClass, RiskBadge, StatusBadge } from './Badges';
import { ReviewSection } from './ReviewSection';
import { VideoClipPlayer } from './VideoClipPlayer';

interface IncidentDetailsViewProps {
  activeAlert: AlertItem | undefined;
  sortedAlerts: AlertItem[];
  videoClips: Record<string, VideoClipItem>;
  loadingClipIds?: Record<string, boolean>;
  scrubSec: number;
  isPlayingEvidence: boolean;
  onSelectAlert: (alertId: string) => void;
  onTogglePlay: () => void;
  onResetPlay: () => void;
  onScrubChange: (sec: number) => void;
  onSaveReview: (
    alertId: string,
    status: ReviewStatus,
    notes: string
  ) => Promise<{ ok: boolean; msg: string }>;
  onOpenIncident: (alertId: string, camId?: string) => void;
  onBackToAlerts: () => void;
  onBackToMonitoring: () => void;
  onOpenUpload: () => void;
  aiReport?: AiIncidentReport | null;
  generatingReport?: boolean;
  reportError?: string | null;
  onGenerateReport?: (alert: AlertItem) => void;
  onDeleteReport?: (alertId: string) => void;
  scrollToReportAlertId?: string | null;
  onClearScrollToReport?: () => void;
}

export const IncidentDetailsView: React.FC<IncidentDetailsViewProps> = ({
  activeAlert,
  sortedAlerts,
  videoClips,
  loadingClipIds = {},
  scrubSec,
  isPlayingEvidence,
  onSelectAlert,
  onTogglePlay,
  onResetPlay,
  onScrubChange,
  onSaveReview,
  onOpenIncident,
  onBackToAlerts,
  onBackToMonitoring,
  onOpenUpload,
  aiReport = null,
  generatingReport = false,
  reportError = null,
  onGenerateReport,
  onDeleteReport,
  scrollToReportAlertId = null,
  onClearScrollToReport,
}) => {
  const { lang } = useLang();
  const reportSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!scrollToReportAlertId || !activeAlert || !aiReport) return;
    if (
      activeAlert.alert_id === scrollToReportAlertId &&
      aiReport.alert_id === scrollToReportAlertId
    ) {
      const timer = window.setTimeout(() => {
        reportSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 90);
      onClearScrollToReport?.();
      return () => window.clearTimeout(timer);
    }
  }, [scrollToReportAlertId, activeAlert, aiReport, onClearScrollToReport]);

  if (!activeAlert) {
    return (
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12 py-8">
        <div className="rounded-[24px] border border-dashed border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-10 text-center space-y-4">
          <div className="text-lg font-medium text-[#161616] dark:text-[#efece6]">
            {lang === 'en' ? 'No incident selected' : 'Одоогоор шалгах үйл явдал алга байна'}
          </div>
          <p className="text-xs text-[#65635e] dark:text-[#8e8c87] max-w-[44ch] mx-auto">
            {lang === 'en'
              ? 'Upload store footage for AI analysis or return to Live Monitoring.'
              : 'Шинэ видео бичлэг байршуулж PoseLift загвараар шалгах эсвэл хяналтын хэсэг рүү буцна уу.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={onOpenUpload}
              className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:bg-[#2a2926] dark:hover:bg-white hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-[0.98] px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 transition-all duration-200 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'Analyze Video' : 'Бичлэг шалгах'}</span>
            </button>
            <button
              type="button"
              onClick={onBackToMonitoring}
              className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:bg-[#ffffff] dark:hover:bg-[#1f1e1c] hover:border-[#161616]/40 dark:hover:border-[#8e8c87] hover:-translate-y-0.5 hover:shadow-sm active:translate-y-0 active:scale-[0.98] px-4 py-2 text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-all duration-200 cursor-pointer"
            >
              {lang === 'en' ? 'Back to Live Monitoring' : 'Хяналт руу буцах'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentIdx = sortedAlerts.findIndex((a) => a.alert_id === activeAlert.alert_id);

  return (
    <div className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12 py-8 space-y-5">
      <header className="flex flex-wrap justify-between items-end gap-2 pb-4 border-b border-[#d7d3ca] dark:border-[#262523]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en' ? 'Clip Review' : 'Үйл явдлын шинжилгээ'}
          </p>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-medium tracking-[-0.04em] text-[#161616] dark:text-[#efece6]">
            {lang === 'en' ? 'Incident Playback & Review' : 'Үйл явдлын түүх ба бичлэг шалгалт'}
          </h1>
        </div>
        <button
          type="button"
          onClick={onBackToAlerts}
          className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#161616] hover:border-[#161616]/50 dark:hover:border-[#8e8c87] hover:-translate-y-0.5 hover:shadow-sm active:translate-y-0 active:scale-[0.98] px-4 py-2 text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-all duration-200 cursor-pointer"
        >
          {lang === 'en' ? '← Back to Incident Log' : '← Анхааруулга руу буцах'}
        </button>
      </header>

      <nav aria-label={lang === 'en' ? 'Incident selector' : 'Үйл явдал сонгогч'} className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-3 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
        <button
          type="button"
          disabled={currentIdx <= 0}
          onClick={() => currentIdx > 0 && onSelectAlert(sortedAlerts[currentIdx - 1].alert_id)}
          className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] px-4 py-2 disabled:opacity-40 text-xs font-semibold text-[#161616] dark:text-[#efece6] whitespace-nowrap cursor-pointer"
        >
          {lang === 'en' ? '← Previous' : '← Өмнөх'}
        </button>
        <select
          value={activeAlert.alert_id}
          onChange={(e) => onSelectAlert(e.target.value)}
          className="flex-1 px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
        >
          {sortedAlerts.map((a) => (
            <option key={a.alert_id} value={a.alert_id}>
              {a.alert_id} — {a.timestamp} · {trText(a.camera_name || a.camera_id, lang)} (
              {trReviewStatus(a.review_status, lang)})
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={currentIdx >= sortedAlerts.length - 1}
          onClick={() =>
            currentIdx < sortedAlerts.length - 1 &&
            onSelectAlert(sortedAlerts[currentIdx + 1].alert_id)
          }
          className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] px-4 py-2 disabled:opacity-40 text-xs font-semibold text-[#161616] dark:text-[#efece6] whitespace-nowrap cursor-pointer"
        >
          {lang === 'en' ? 'Next →' : 'Дараах →'}
        </button>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section aria-label={lang === 'en' ? 'Clip & Review Form' : 'Бичлэг ба шалгалтын хэсэг'} className="lg:col-span-7 space-y-4">
          <VideoClipPlayer
            alert={activeAlert}
            videoClip={videoClips[activeAlert.video_clip_id]}
            isLoadingClip={Boolean(
              loadingClipIds[activeAlert.alert_id] || loadingClipIds[activeAlert.video_clip_id]
            )}
            scrubSec={scrubSec}
            playing={isPlayingEvidence}
            onTogglePlay={onTogglePlay}
            onReset={onResetPlay}
            onScrubChange={onScrubChange}
          />

          <ReviewSection
            alert={activeAlert}
            defaultExpanded
            showHistory
            onSaveReview={onSaveReview}
            onAfterSave={onBackToAlerts}
          />
        </section>

        <aside aria-label={lang === 'en' ? 'Incident Details & Timeline' : 'Үйл явдлын дэлгэрэнгүй'} className="lg:col-span-5 space-y-4">
          <section className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 space-y-2.5">
            <h2 className="text-sm font-semibold text-[#161616] dark:text-[#efece6] pb-2 border-b border-[#e7e4de] dark:border-[#262523]">
              {lang === 'en'
                ? 'AI Summary & Event Timeline'
                : 'AI тайлбар ба бичлэгийн цагийн дараалал'}
            </h2>
            <p className="text-xs text-[#5e5c57] dark:text-[#bfbcb7] leading-relaxed">
              {trText(activeAlert.genai_explanation, lang)}
            </p>
            <div className="pt-2.5 border-t border-[#e7e4de] dark:border-[#262523] space-y-1.5 text-xs text-[#5e5c57] dark:text-[#bfbcb7]">
              <div>
                <span className="font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                  {lang === 'en' ? '-5.0s – 0.0s:' : '-5.0с – 0.0с:'}
                </span>{' '}
                {lang === 'en' ? 'Approach & context' : 'Үйл явдлын өмнөх хэсэг'}
              </div>
              <div>
                <span className="font-mono-tabular font-semibold text-[#ba3d2c] dark:text-[#ed5145]">
                  {lang === 'en' ? '0.0s – 3.0s:' : '0.0с – 3.0с:'}
                </span>{' '}
                {lang === 'en' ? 'Suspicious action flagged' : 'Сэжигтэй хөдөлгөөн илэрсэн хэсэг'}
              </div>
              <div>
                <span className="font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                  {lang === 'en' ? '3.0s – +5.0s:' : '3.0с – +5.0с:'}
                </span>{' '}
                {lang === 'en' ? 'Follow-through & exit' : 'Үйл явдлын дараах хэсэг'}
              </div>
            </div>
          </section>

          <section className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-[#e7e4de] dark:border-[#262523]">
              <h2 className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
                {lang === 'en' ? 'Incident Details' : 'Үйл явдлын мэдээлэл'}
              </h2>
              <div className="flex gap-2">
                <RiskBadge risk={activeAlert.risk_level} />
                <StatusBadge status={activeAlert.review_status} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <span className="text-[#65635e] dark:text-[#8e8c87]">ID:</span>{' '}
                <strong className="font-mono-tabular text-[#161616] dark:text-[#efece6]">
                  {activeAlert.alert_id}
                </strong>
              </div>
              <div>
                <span className="text-[#65635e] dark:text-[#8e8c87]">
                  {lang === 'en' ? 'Camera:' : 'Камер:'}
                </span>{' '}
                <strong className="text-[#161616] dark:text-[#efece6]">
                  {trText(
                    activeAlert.camera_name ||
                      `${activeAlert.camera_id} — ${activeAlert.camera_location}`,
                    lang
                  )}
                </strong>
              </div>
              <div>
                <span className="text-[#65635e] dark:text-[#8e8c87]">
                  {lang === 'en' ? 'Timestamp:' : 'Илэрсэн цаг:'}
                </span>{' '}
                <time className="font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                  {activeAlert.timestamp}
                </time>
              </div>
              <div>
                <span className="text-[#65635e] dark:text-[#8e8c87]">
                  {lang === 'en' ? 'Confidence:' : 'AI үнэлгээ:'}
                </span>{' '}
                <strong className={`font-mono-tabular ${getRiskTextClass(activeAlert.risk_level)}`}>
                  {Math.round(activeAlert.ml_score * 100)}%
                </strong>
              </div>
            </div>
            <div className="pt-2.5 border-t border-[#e7e4de] dark:border-[#262523] text-xs space-y-2 text-[#5e5c57] dark:text-[#bfbcb7]">
              <div className="rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] border border-[#e7e4de] dark:border-[#262523] p-2.5">
                <div className="text-[11px] font-semibold text-[#65635e] dark:text-[#8e8c87] mb-0.5">
                  {lang === 'en' ? 'Summary' : 'Товч тайлбар'}
                </div>
                <p className="text-sm font-medium leading-relaxed text-[#161616] dark:text-[#efece6]">
                  {trText(activeAlert.movement_summary, lang)}
                </p>
              </div>
              <div>
                <strong className="text-[#161616] dark:text-[#efece6]">
                  {lang === 'en' ? 'Torso pivot:' : 'Биеийн чиглэл:'}
                </strong>{' '}
                {lang === 'en'
                  ? `Torso/shoulder orientation shifted ${activeAlert.movement_features.orientation_changes_count} time(s) inside the ${activeAlert.movement_features.sequence_duration_sec.toFixed(1)}s window.`
                  : activeAlert.movement_features.body_orientation_changes}
              </div>
              <div>
                <strong className="text-[#161616] dark:text-[#efece6]">
                  {lang === 'en' ? 'Hand reach:' : 'Гарын байрлал:'}
                </strong>{' '}
                {lang === 'en'
                  ? `Active hand trajectory displacement lasted ${activeAlert.movement_features.hand_duration_sec.toFixed(1)}s.`
                  : activeAlert.movement_features.hand_position_changes}
              </div>
              <div>
                <strong className="text-[#161616] dark:text-[#efece6]">
                  {lang === 'en' ? 'Duration:' : 'Хугацаа:'}
                </strong>{' '}
                {trText(activeAlert.movement_features.movement_duration, lang)}
              </div>
            </div>

            {onGenerateReport && (
              <div className="no-print pt-3 border-t border-[#e7e4de] dark:border-[#262523] space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#161616] dark:text-[#efece6] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#65635e] dark:text-[#8e8c87]" />
                      <span>
                        {lang === 'en' ? 'AI Report (Gemini)' : 'AI тайлан үүсгэх (Gemini)'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[#65635e] dark:text-[#8e8c87]">
                      {lang === 'en'
                        ? 'Create a short, easy-to-read summary and download it as PDF.'
                        : 'Хэн ч уншаад шууд ойлгох энгийн тайлан үүсгэж, PDF болгон татна.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={generatingReport}
                  onClick={() => onGenerateReport(activeAlert)}
                  className="w-full rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:bg-[#2a2926] dark:hover:bg-white hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-[0.98] disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none px-4 py-2.5 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-all duration-200 cursor-pointer"
                >
                  {generatingReport ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{lang === 'en' ? 'Generating...' : 'Тайлан үүсгэж байна...'}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {aiReport
                          ? lang === 'en'
                            ? 'Regenerate AI Report'
                            : 'AI тайлан дахин үүсгэх'
                          : lang === 'en'
                            ? 'Generate AI Report'
                            : 'AI тайлан үүсгэх'}
                      </span>
                    </>
                  )}
                </button>
                {reportError && (
                  <div className="flex items-start gap-2 rounded-[12px] border border-[#f5c2c0] bg-[#fef3f2] dark:border-[#5e2926] dark:bg-[#231211] px-3 py-2 text-[11px] text-[#b42318] dark:text-[#f89b94]">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{reportError}</span>
                  </div>
                )}
              </div>
            )}

            <p className="text-[11px] text-[#65635e] dark:text-[#8e8c87] bg-[#f7f5f0] dark:bg-[#161616] border border-[#e7e4de] dark:border-[#262523] rounded-[12px] px-3 py-2">
              {trDisclaimer(lang)}
            </p>
          </section>
        </aside>
      </div>

      {onGenerateReport && aiReport && (
        <section
          ref={reportSectionRef}
          aria-label={lang === 'en' ? 'AI Incident Report (Gemini)' : 'AI тайлан (Gemini)'}
          className="space-y-3 scroll-mt-6"
        >
          <AiReportCard
            report={aiReport}
            printable
            regenerating={generatingReport}
            onRegenerate={() => onGenerateReport(activeAlert)}
            onDelete={onDeleteReport ? () => onDeleteReport(activeAlert.alert_id) : undefined}
          />
        </section>
      )}

      <section aria-label={lang === 'en' ? 'Recent Incidents' : 'Өмнөх сэжигтэй үйл явдлууд'} className="pt-4 border-t border-[#d7d3ca] dark:border-[#262523]">
        <div className="flex justify-between items-baseline mb-3">
          <h2 className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
            {lang === 'en' ? 'Recent Incidents' : 'Өмнөх сэжигтэй үйл явдлууд'}
          </h2>
          <span className="text-xs text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en'
              ? 'Select any incident card to review its clip'
              : 'Аль ч тохиолдлыг дарж бичлэг рүү шилжинэ'}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {sortedAlerts.slice(0, 6).map((hist) => {
            const clip = videoClips[hist.video_clip_id];
            const clipBadge =
              clip?.live_frames?.length
                ? lang === 'en'
                  ? 'Phone Feed'
                  : 'Утасны бичлэг'
                : clip?.source_type === 'cctv_clip'
                  ? lang === 'en'
                    ? 'CCTV Clip'
                    : 'CCTV бичлэг'
                  : clip?.source_type === 'demo_clip'
                    ? lang === 'en'
                      ? 'Sample Clip'
                      : 'Demo бичлэг'
                    : hist.has_saved_clip
                      ? lang === 'en'
                        ? 'Saved Clip'
                        : 'Хадгалсан бичлэг'
                      : lang === 'en'
                        ? 'No Clip'
                        : 'Бичлэггүй';
            const camName = trText(
              hist.camera_name || `${hist.camera_id} — ${hist.camera_location}`,
              lang
            );
            return (
              <article
                key={hist.alert_id}
                className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 flex flex-col justify-between"
              >
                <div>
                  <div className="flex justify-between items-center text-xs text-[#65635e] dark:text-[#8e8c87] mb-2">
                    <span>{clipBadge}</span>
                    <span className="font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                      {lang === 'en' ? 'Confidence' : 'AI'} {Math.round(hist.ml_score * 100)}%
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
                    {camName}
                  </h3>
                  <div className="font-mono-tabular text-xs text-[#65635e] dark:text-[#8e8c87] mt-1">
                    {hist.alert_id} · <time>{hist.timestamp}</time>
                  </div>
                  <div className="mt-2">
                    <StatusBadge status={hist.review_status} />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenIncident(hist.alert_id, hist.camera_id)}
                  className="w-full mt-3 py-2 px-3 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-colors cursor-pointer"
                >
                  {lang === 'en' ? 'View Clip' : 'Бичлэг үзэх'}
                </button>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
};
