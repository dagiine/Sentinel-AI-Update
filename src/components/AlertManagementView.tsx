import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import { AlertItem, CameraItem, ReviewStatus } from '../data/mockData';
import { AiIncidentReport } from '../lib/aiReport';
import { trReviewStatus, trRisk, trText, useLang } from '../lib/i18n';
import { getRiskTextClass, RiskBadge } from './Badges';

interface AlertManagementViewProps {
  alerts: AlertItem[];
  cameras: CameraItem[];
  aiReports?: AiIncidentReport[];
  generatingReportAlertId?: string | null;
  reportError?: string | null;
  onOpenUpload: () => void;
  onOpenIncident: (alertId: string, cameraId: string) => void;
  onSaveReview: (
    alertId: string,
    status: ReviewStatus,
    notes: string
  ) => Promise<{ ok: boolean; msg: string }>;
  onGenerateAndOpenReport?: (alert: AlertItem) => void;
}

const ALERT_FILTER_KEYS = [
  'Бүх төлөв',
  'Шалгах шаардлагатай',
  'Баталгаажсан',
  'Буруу анхааруулга',
  'Өндөр эрсдэл',
  'Дунд эрсдэл',
] as const;

function getRiskAccentBar(risk: AlertItem['risk_level'], isPending: boolean): string {
  if (!isPending) return 'border-l-[#d7d3ca] dark:border-l-[#302f2f]';
  if (risk === 'Өндөр') return 'border-l-[#d92d20] dark:border-l-[#f04438]';
  if (risk === 'Дунд') return 'border-l-[#d4961a] dark:border-l-[#f0d97a]';
  return 'border-l-[#1f6b41] dark:border-l-[#5fb477]';
}

function getScoreBarColor(risk: AlertItem['risk_level']): string {
  if (risk === 'Өндөр') return 'bg-[#d92d20] dark:bg-[#f04438]';
  if (risk === 'Дунд') return 'bg-[#d4961a] dark:bg-[#f0d97a]';
  return 'bg-[#1f6b41] dark:bg-[#5fb477]';
}

export const AlertManagementView: React.FC<AlertManagementViewProps> = ({
  alerts,
  cameras,
  aiReports = [],
  generatingReportAlertId = null,
  reportError = null,
  onOpenUpload,
  onOpenIncident,
  onSaveReview,
  onGenerateAndOpenReport,
}) => {
  const { lang } = useLang();
  const [searchQuery, setSearchQuery] = useState('');
  const [cameraFilter, setCameraFilter] = useState<string>('Бүх камер');
  const [alertFilter, setAlertFilter] = useState<string>('Бүх төлөв');
  const [dateFilter, setDateFilter] = useState<string>('');

  const reportAlertIdSet = useMemo(
    () => new Set(aiReports.map((r) => r.alert_id)),
    [aiReports]
  );

  const filterLabel = (opt: string) => {
    if (lang === 'mn') return opt;
    switch (opt) {
      case 'Бүх төлөв':
        return 'All Statuses';
      case 'Шалгах шаардлагатай':
        return 'Needs Review';
      case 'Баталгаажсан':
        return 'Confirmed';
      case 'Буруу анхааруулга':
        return 'False Alert';
      case 'Өндөр эрсдэл':
        return trRisk('Өндөр', 'en');
      case 'Дунд эрсдэл':
        return trRisk('Дунд', 'en');
      default:
        return opt;
    }
  };

  const kpi = useMemo(
    () => ({
      total: alerts.length,
      pending: alerts.filter((a) => a.review_status === 'Шалгах шаардлагатай').length,
      high: alerts.filter((a) => a.risk_level === 'Өндөр').length,
      confirmed: alerts.filter((a) => a.review_status === 'Баталгаажсан').length,
    }),
    [alerts]
  );

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    cameraFilter !== 'Бүх камер' ||
    alertFilter !== 'Бүх төлөв' ||
    Boolean(dateFilter);

  const resetFilters = () => {
    setSearchQuery('');
    setCameraFilter('Бүх камер');
    setAlertFilter('Бүх төлөв');
    setDateFilter('');
  };

  const filteredAlerts = useMemo(() => {
    return alerts
      .filter((item) => {
        if (cameraFilter !== 'Бүх камер' && item.camera_id !== cameraFilter) return false;
        if (dateFilter && !item.timestamp.startsWith(dateFilter)) return false;

        if (alertFilter === 'Өндөр эрсдэл' && item.risk_level !== 'Өндөр') return false;
        if (alertFilter === 'Дунд эрсдэл' && item.risk_level !== 'Дунд') return false;
        if (alertFilter === 'Шалгах шаардлагатай' && item.review_status !== 'Шалгах шаардлагатай')
          return false;
        if (alertFilter === 'Баталгаажсан' && item.review_status !== 'Баталгаажсан') return false;
        if (alertFilter === 'Буруу анхааруулга' && item.review_status !== 'Буруу анхааруулга')
          return false;

        if (searchQuery.trim()) {
          const hay = `${item.alert_id} ${item.camera_id} ${item.camera_location} ${trText(
            item.camera_location,
            lang
          )} ${item.movement_summary} ${trText(item.movement_summary, lang)}`.toLowerCase();
          if (!hay.includes(searchQuery.trim().toLowerCase())) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aPend = a.review_status === 'Шалгах шаардлагатай' ? 0 : 1;
        const bPend = b.review_status === 'Шалгах шаардлагатай' ? 0 : 1;
        if (aPend !== bPend) return aPend - bPend;
        return b.timestamp.localeCompare(a.timestamp);
      });
  }, [alerts, cameraFilter, dateFilter, alertFilter, searchQuery, lang]);

  const kpiCards = [
    {
      key: 'Бүх төлөв',
      label: lang === 'en' ? 'Total Alerts' : 'Нийт анхааруулга',
      value: kpi.total,
      tone: 'text-[#161616] dark:text-[#efece6]',
      activeRing: 'border-[#161616] dark:border-[#efece6]',
    },
    {
      key: 'Шалгах шаардлагатай',
      label: lang === 'en' ? 'Needs Review' : 'Шалгах шаардлагатай',
      value: kpi.pending,
      tone: 'text-[#8a5d0e] dark:text-[#f0d97a]',
      activeRing: 'border-[#d4961a] dark:border-[#f0d97a]',
    },
    {
      key: 'Өндөр эрсдэл',
      label: lang === 'en' ? 'High Risk' : 'Өндөр эрсдэл',
      value: kpi.high,
      tone: 'text-[#b42318] dark:text-[#f89b94]',
      activeRing: 'border-[#d92d20] dark:border-[#f04438]',
    },
    {
      key: 'Баталгаажсан',
      label: lang === 'en' ? 'Confirmed' : 'Баталгаажсан',
      value: kpi.confirmed,
      tone: 'text-[#1f6b41] dark:text-[#6fd193]',
      activeRing: 'border-[#1f6b41] dark:border-[#5fb477]',
    },
  ];

  return (
    <div className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12 py-8 space-y-5">
      {/* Page Header */}
      <header className="flex flex-wrap justify-between items-end gap-3 pb-4 border-b border-[#d7d3ca] dark:border-[#262523]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en' ? 'Incident Triage' : 'Анхааруулгын удирдлага'}
          </p>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-medium tracking-[-0.04em] text-[#161616] dark:text-[#efece6]">
            {lang === 'en' ? 'Incident Log' : 'Анхааруулга'}
          </h1>
        </div>
        <button
          type="button"
          onClick={onOpenUpload}
          className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:bg-[#2a2926] dark:hover:bg-white hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-[0.98] px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 transition-all duration-200 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>{lang === 'en' ? 'Analyze Video' : 'Бичлэг шалгах'}</span>
        </button>
      </header>

      {/* Interactive KPI Filter Cards */}
      <section
        aria-label={lang === 'en' ? 'Quick status summary' : 'Түргэн тойм'}
        className="grid grid-cols-2 lg:grid-cols-4 gap-3"
      >
        {kpiCards.map((card) => {
          const isActive = alertFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setAlertFilter(isActive && card.key !== 'Бүх төлөв' ? 'Бүх төлөв' : card.key)}
              className={`text-left rounded-[18px] border bg-[#ffffff] dark:bg-[#111110] px-4 py-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm cursor-pointer ${
                isActive
                  ? `${card.activeRing} ring-1 ring-current/15`
                  : 'border-[#d7d3ca] dark:border-[#302f2f] hover:border-[#8e8c87]'
              }`}
            >
              <div className="text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87]">
                {card.label}
              </div>
              <div className={`font-mono-tabular text-2xl sm:text-3xl font-semibold mt-1 ${card.tone}`}>
                {card.value}
              </div>
            </button>
          );
        })}
      </section>

      {/* Filter Bar */}
      <section
        aria-label={lang === 'en' ? 'Filters' : 'Шүүлтүүр'}
        className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
              {lang === 'en' ? 'Search' : 'Хайлт'}
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#65635e] dark:text-[#8e8c87] absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={lang === 'en' ? 'ID, camera, or note...' : 'ID, камер, тайлбараар хайх...'}
                className="w-full pl-9 pr-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6] placeholder:text-[#8e8c87] focus:border-[#161616] dark:focus:border-[#efece6] outline-none transition-colors"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
              {lang === 'en' ? 'Camera' : 'Камер'}
            </label>
            <select
              value={cameraFilter}
              onChange={(e) => setCameraFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6] hover:border-[#8e8c87] transition-colors cursor-pointer"
            >
              <option value="Бүх камер">{lang === 'en' ? 'All Cameras' : 'Бүх камер'}</option>
              {cameras.map((c, idx) => (
                <option key={c.docId || `${c.camera_id}-${idx}`} value={c.camera_id}>
                  {trText(c.name, lang)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
              {lang === 'en' ? 'Status' : 'Төлөв'}
            </label>
            <select
              value={alertFilter}
              onChange={(e) => setAlertFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6] hover:border-[#8e8c87] transition-colors cursor-pointer"
            >
              {ALERT_FILTER_KEYS.map((opt) => (
                <option key={opt} value={opt}>
                  {filterLabel(opt)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
              {lang === 'en' ? 'Date' : 'Огноо'}
            </label>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6] hover:border-[#8e8c87] transition-colors"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#e7e4de] dark:border-[#262523] text-xs">
          <span className="text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en'
              ? `Showing ${filteredAlerts.length} of ${alerts.length} alerts`
              : `Нийт ${alerts.length}-аас ${filteredAlerts.length} анхааруулга харагдаж байна`}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#161616] dark:hover:border-[#efece6] hover:-translate-y-0.5 px-3 py-1 text-[11px] font-semibold text-[#161616] dark:text-[#efece6] transition-all duration-200 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{lang === 'en' ? 'Reset filters' : 'Шүүлтүүр цэвэрлэх'}</span>
            </button>
          )}
        </div>
      </section>

      {reportError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[14px] border border-[#f5c2c0] bg-[#fef3f2] dark:border-[#5e2926] dark:bg-[#231211] px-4 py-3 text-xs text-[#b42318] dark:text-[#f89b94]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{reportError}</span>
        </div>
      )}

      {/* Spacious Card-List Layout */}
      <section aria-label={lang === 'en' ? 'Incidents List' : 'Анхааруулгын жагсаалт'} className="space-y-3">
        {filteredAlerts.length === 0 ? (
          <div className="rounded-[20px] border border-dashed border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-10 text-center space-y-2">
            <p className="text-sm font-medium text-[#161616] dark:text-[#efece6]">
              {alerts.length === 0
                ? lang === 'en'
                  ? 'No incidents logged yet.'
                  : 'Одоогоор бүртгэгдсэн анхааруулга алга байна.'
                : lang === 'en'
                  ? 'No incidents match your filters.'
                  : 'Шүүлтүүрт тохирох анхааруулга олдсонгүй.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#161616] dark:hover:border-[#efece6] hover:-translate-y-0.5 px-4 py-1.5 text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-all duration-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Clear filters' : 'Шүүлтүүр цэвэрлэх'}</span>
              </button>
            )}
          </div>
        ) : (
          filteredAlerts.map((a) => {
            const camName = trText(
              a.camera_name ||
                cameras.find((c) => c.camera_id === a.camera_id)?.name ||
                `${a.camera_id} — ${a.camera_location}`,
              lang
            );
            const isPending = a.review_status === 'Шалгах шаардлагатай';
            const scorePct = Math.round(a.ml_score * 100);
            const hasAiReport = reportAlertIdSet.has(a.alert_id);
            const isGenerating = generatingReportAlertId === a.alert_id;

            return (
              <article
                key={a.alert_id}
                className={`group rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] border-l-4 ${getRiskAccentBar(
                  a.risk_level,
                  isPending
                )} bg-[#ffffff] dark:bg-[#111110] hover:border-[#b5afa2] dark:hover:border-[#4b4844] hover:shadow-md transition-all duration-200 p-4 sm:p-5`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                  {/* Left: Core Info */}
                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono-tabular font-bold text-[#161616] dark:text-[#efece6]">
                        {a.alert_id}
                      </span>
                      <RiskBadge risk={a.risk_level} />
                      <span className="inline-flex items-center gap-1 rounded-md border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] px-2 py-0.5 text-[11px] font-medium text-[#5e5c57] dark:text-[#bfbcb7]">
                        <Camera className="w-3 h-3" />
                        <span>{camName}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono-tabular text-[11px] text-[#65635e] dark:text-[#8e8c87]">
                        <Clock className="w-3 h-3" />
                        <time>{a.timestamp}</time>
                      </span>
                      {a.has_saved_clip && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#b7dec5] bg-[#eaf7ef] dark:border-[#25543a] dark:bg-[#10291b] px-2 py-0.5 text-[10px] font-semibold text-[#1f6b41] dark:text-[#6fd193]">
                          {lang === 'en' ? 'Saved Clip' : 'Хадгалсан бичлэг'}
                        </span>
                      )}
                      {hasAiReport &&
                        (onGenerateAndOpenReport ? (
                          <button
                            type="button"
                            onClick={() => onGenerateAndOpenReport(a)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#b7dec5] dark:border-[#25543a] bg-[#eaf7ef] dark:bg-[#10291b] hover:bg-[#daf1e3] dark:hover:bg-[#163624] px-2 py-0.5 text-[10px] font-semibold text-[#1f6b41] dark:text-[#6fd193] transition-colors cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            {lang === 'en' ? 'AI Report Ready' : 'AI тайлантай'}
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#1b1a18] px-2 py-0.5 text-[10px] font-semibold text-[#161616] dark:text-[#efece6]">
                            <CheckCircle2 className="w-3 h-3 text-[#237a4b] dark:text-[#5fb477]" />
                            {lang === 'en' ? 'AI Report Ready' : 'AI тайлантай'}
                          </span>
                        ))}
                    </div>

                    <p className="text-sm sm:text-[15px] font-medium leading-snug text-[#161616] dark:text-[#efece6]">
                      {trText(a.movement_summary, lang)}
                    </p>
                  </div>

                  {/* Right: Score Meter + Status + Action Buttons */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 lg:shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-[#e7e4de] dark:border-[#262523]">
                    {/* AI Confidence Meter */}
                    <div className="w-24 shrink-0 space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#65635e] dark:text-[#8e8c87]">AI</span>
                        <span className={`font-mono-tabular font-bold ${getRiskTextClass(a.risk_level)}`}>
                          {scorePct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#e7e4de] dark:bg-[#262523] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${getScoreBarColor(a.risk_level)}`}
                          style={{ width: `${Math.min(100, Math.max(4, scorePct))}%` }}
                        />
                      </div>
                    </div>

                    {/* Status Selector */}
                    <select
                      value={a.review_status}
                      onChange={(e) =>
                        onSaveReview(a.alert_id, e.target.value as ReviewStatus, a.employee_notes)
                      }
                      aria-label={lang === 'en' ? 'Review status' : 'Шалгалтын төлөв'}
                      className={`px-3 py-2 text-[11px] border rounded-full font-semibold transition-all duration-200 cursor-pointer ${
                        isPending
                          ? 'border-[#f5c2c0] bg-[#fdecec] text-[#b42318] hover:border-[#d92d20] dark:border-[#7a2e2b] dark:bg-[#3a1615] dark:text-[#f89b94]'
                          : 'border-[#d7d3ca] bg-[#f7f5f0] text-[#161616] hover:border-[#8e8c87] dark:border-[#302f2f] dark:bg-[#161616] dark:text-[#efece6]'
                      }`}
                    >
                      <option value="Шалгах шаардлагатай">
                        {trReviewStatus('Шалгах шаардлагатай', lang)}
                      </option>
                      <option value="Баталгаажсан">
                        {trReviewStatus('Баталгаажсан', lang)}
                      </option>
                      <option value="Буруу анхааруулга">
                        {trReviewStatus('Буруу анхааруулга', lang)}
                      </option>
                    </select>

                    {/* Quick AI Report Button */}
                    {onGenerateAndOpenReport && (
                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={() => onGenerateAndOpenReport(a)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:bg-[#ffffff] dark:hover:bg-[#22201d] hover:border-[#161616] dark:hover:border-[#efece6] hover:-translate-y-0.5 hover:shadow-sm active:translate-y-0 active:scale-[0.98] disabled:opacity-50 px-3.5 py-2 text-[11px] font-semibold text-[#161616] dark:text-[#efece6] whitespace-nowrap transition-all duration-200 cursor-pointer"
                      >
                        {isGenerating ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : hasAiReport ? (
                          <FileText className="w-3.5 h-3.5 text-[#237a4b] dark:text-[#5fb477]" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {hasAiReport
                            ? lang === 'en'
                              ? 'View Report'
                              : 'Тайлан үзэх'
                            : lang === 'en'
                              ? 'AI Report'
                              : 'AI тайлан'}
                        </span>
                      </button>
                    )}

                    {/* Primary Review Button */}
                    <button
                      type="button"
                      onClick={() => onOpenIncident(a.alert_id, a.camera_id)}
                      className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:bg-[#2a2926] dark:hover:bg-white hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-[0.98] px-4 py-2 text-[11px] font-semibold whitespace-nowrap transition-all duration-200 cursor-pointer"
                    >
                      {lang === 'en' ? 'Review' : 'Шалгах'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
};
