import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { AiIncidentReport, formatAiReportAsText } from '../lib/aiReport';
import { useLang } from '../lib/i18n';
import { exportAiReportToPdf } from '../lib/pdfExport';

interface AiReportCardProps {
  report: AiIncidentReport;
  printable?: boolean;
  regenerating?: boolean;
  compact?: boolean;
  onRegenerate?: () => void;
  onDelete?: () => void;
}

function getReportRiskClasses(riskLevel: string): string {
  const norm = riskLevel.trim().toLowerCase();
  if (norm === 'high' || norm === 'өндөр') {
    return 'border-[#f5c2c0] bg-[#fdecec] text-[#b42318] dark:border-[#7a2e2b] dark:bg-[#3a1615] dark:text-[#f89b94]';
  }
  if (norm === 'medium' || norm === 'дунд') {
    return 'border-[#ecd496] bg-[#fef7e0] text-[#8a5d0e] dark:border-[#6e5619] dark:bg-[#33270e] dark:text-[#f0d97a]';
  }
  return 'border-[#b7dec5] bg-[#eaf7ef] text-[#1f6b41] dark:border-[#25543a] dark:bg-[#10291b] dark:text-[#6fd193]';
}

function formatGeneratedTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace('T', ' ');
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes()
  ).padStart(2, '0')}`;
}

export const AiReportCard: React.FC<AiReportCardProps> = ({
  report,
  printable = false,
  regenerating = false,
  compact = false,
  onRegenerate,
  onDelete,
}) => {
  const { lang } = useLang();
  const [copied, setCopied] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfSaved, setPdfSaved] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatAiReportAsText(report));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    setPdfError(null);
    setPdfSaved(false);
    try {
      await exportAiReportToPdf(report, lang);
      setPdfSaved(true);
      setTimeout(() => setPdfSaved(false), 2200);
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? err.message
          : lang === 'en'
            ? 'Could not generate PDF file.'
            : 'PDF файл үүсгэж чадсангүй.'
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  const scorePct = Math.round(
    (Number.isFinite(report.detection.anomaly_score) ? report.detection.anomaly_score : 0) * 100
  );
  const generatedStr = formatGeneratedTime(report.generated_at);

  return (
    <article
      id={printable ? 'sentinel-print-report' : undefined}
      className={`rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] ${
        compact ? 'p-4 space-y-3.5' : 'p-5 sm:p-6 space-y-5'
      }`}
    >
      {/* Top Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-[#e7e4de] dark:border-[#262523]">
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#65635e] dark:text-[#8e8c87]">
            <FileText className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'Simple AI Summary' : 'AI товч тайлан'}</span>
          </div>
          <h3
            className={`font-semibold tracking-[-0.02em] text-[#161616] dark:text-[#efece6] ${
              compact ? 'text-base' : 'text-lg sm:text-xl'
            }`}
          >
            {report.event_label}
          </h3>
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span
              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${getReportRiskClasses(
                report.detection.risk_level
              )}`}
            >
              {report.detection.risk_level}
            </span>
            <span className="inline-flex items-center rounded-md border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] px-2 py-0.5 text-[11px] font-medium text-[#161616] dark:text-[#efece6]">
              {report.detection.status}
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="no-print flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:bg-[#ffffff] dark:hover:bg-[#1f1e1c] hover:border-[#161616]/40 dark:hover:border-[#8e8c87] hover:-translate-y-0.5 hover:shadow-sm active:translate-y-0 active:scale-[0.98] px-3 py-1.5 text-[11px] font-semibold text-[#161616] dark:text-[#efece6] transition-all duration-200 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#237a4b] dark:text-[#5fb477]" />
                <span>{lang === 'en' ? 'Copied' : 'Хуулсан'}</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Copy' : 'Хуулах'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={downloadingPdf}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:bg-[#2a2926] dark:hover:bg-white hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-[0.98] disabled:opacity-55 disabled:hover:translate-y-0 disabled:hover:shadow-none px-3.5 py-1.5 text-[11px] font-semibold transition-all duration-200 cursor-pointer"
          >
            {downloadingPdf ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{lang === 'en' ? 'Saving...' : 'Хадгалж байна...'}</span>
              </>
            ) : pdfSaved ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Downloaded' : 'Татлаа'}</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Download PDF' : 'PDF татах'}</span>
              </>
            )}
          </button>

          {onRegenerate && (
            <button
              type="button"
              disabled={regenerating}
              onClick={onRegenerate}
              title={lang === 'en' ? 'Regenerate report' : 'Дахин үүсгэх'}
              aria-label={lang === 'en' ? 'Regenerate report' : 'Дахин үүсгэх'}
              className="inline-flex items-center gap-1 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:bg-[#ffffff] dark:hover:bg-[#1f1e1c] hover:border-[#161616]/40 dark:hover:border-[#8e8c87] hover:-translate-y-0.5 hover:shadow-sm active:translate-y-0 active:scale-[0.98] disabled:opacity-50 px-2.5 py-1.5 text-[11px] font-semibold text-[#161616] dark:text-[#efece6] transition-all duration-200 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
              {!compact && <span>{lang === 'en' ? 'Refresh' : 'Дахин'}</span>}
            </button>
          )}

          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              title={lang === 'en' ? 'Delete report' : 'Тайлан устгах'}
              aria-label={lang === 'en' ? 'Delete report' : 'Тайлан устгах'}
              className="inline-flex items-center justify-center rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#b42318] hover:bg-[#fef3f2] hover:text-[#b42318] dark:hover:border-[#ed5145] dark:hover:bg-[#231211] dark:hover:text-[#ed5145] hover:-translate-y-0.5 hover:shadow-sm active:translate-y-0 active:scale-[0.98] p-1.5 text-[#65635e] dark:text-[#8e8c87] transition-all duration-200 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {pdfError && (
        <div className="flex items-start gap-2 rounded-[12px] border border-[#f5c2c0] bg-[#fef3f2] dark:border-[#5e2926] dark:bg-[#231211] px-3 py-2 text-xs text-[#b42318] dark:text-[#f89b94]">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{pdfError}</span>
        </div>
      )}

      {/* Simple Scannable Key Facts */}
      <dl
        className={`grid ${
          compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'
        } gap-3 rounded-[14px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] p-3.5 text-xs`}
      >
        <div>
          <dt className="text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en' ? 'Camera' : 'Камер'}
          </dt>
          <dd className="mt-0.5 font-semibold text-[#161616] dark:text-[#efece6] truncate">
            {report.detection.camera_id}
            {report.detection.camera_location ? (
              <span className="block text-[11px] font-normal text-[#65635e] dark:text-[#8e8c87] truncate">
                {report.detection.camera_location}
              </span>
            ) : null}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en' ? 'When' : 'Огноо, цаг'}
          </dt>
          <dd className="mt-0.5 font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
            {report.detection.time}
            <span className="block text-[11px] font-normal text-[#65635e] dark:text-[#8e8c87]">
              {report.detection.date}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en' ? 'AI Confidence' : 'Сэжигтэй магадлал'}
          </dt>
          <dd className="mt-0.5 font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
            {scorePct}%
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en' ? 'Duration' : 'Үргэлжилсэн'}
          </dt>
          <dd className="mt-0.5 font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
            {report.detection.event_duration} {lang === 'en' ? 'sec' : 'сек'}
          </dd>
        </div>
      </dl>

      {/* Plain Language Summary */}
      <div className="space-y-1.5">
        <h4 className="text-xs font-semibold text-[#65635e] dark:text-[#8e8c87]">
          {lang === 'en' ? 'What happened?' : 'Юу болсон бэ?'}
        </h4>
        <p className="text-sm sm:text-[15px] leading-relaxed text-[#161616] dark:text-[#efece6] whitespace-pre-line">
          {report.ai_summary}
        </p>
      </div>

      {/* Why Flagged */}
      {report.why_flagged && (
        <div className="rounded-[12px] border border-[#e7e4de] dark:border-[#262523] bg-[#faf9f6] dark:bg-[#151513] px-3.5 py-2.5 space-y-1">
          <h4 className="text-[11px] font-semibold text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en' ? 'Why did the system flag this?' : 'Яагаад анхааруулсан бэ?'}
          </h4>
          <p className="text-xs sm:text-sm leading-relaxed text-[#3d3b38] dark:text-[#cfccc6]">
            {report.why_flagged}
          </p>
        </div>
      )}

      {/* Simple Numbered Action Checklist */}
      {report.recommended_actions.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en' ? 'What should staff do next?' : 'Дараа нь юу хийх вэ?'}
          </h4>
          <ol className="space-y-2 text-xs sm:text-sm text-[#161616] dark:text-[#efece6]">
            {report.recommended_actions.map((step, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] font-mono-tabular text-[11px] font-bold">
                  {idx + 1}
                </span>
                <span className="leading-relaxed">{step}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Gentle Reminder */}
      <div className="flex items-start gap-2 rounded-[12px] border border-[#ecd496] bg-[#fef9ec] dark:border-[#5a4718] dark:bg-[#211a0b] px-3.5 py-2.5 text-xs leading-relaxed text-[#744e0c] dark:text-[#f0d97a]">
        <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        <p>{report.disclaimer}</p>
      </div>

      {/* Minimal Footer */}
      <div className="pt-2 border-t border-[#e7e4de] dark:border-[#262523] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#65635e] dark:text-[#8e8c87]">
        <span>Generated by Gemini API • Sentinel AI</span>
        {generatedStr && <span className="font-mono-tabular">{generatedStr}</span>}
      </div>
    </article>
  );
};
