import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Download, FileText, Loader2, Sparkles } from 'lucide-react';
import { AlertItem } from '../data/mockData';
import { AiIncidentReport } from '../lib/aiReport';
import { Lang, trReviewStatus, trRisk, trText, useLang } from '../lib/i18n';
import { AiReportCard } from './AiReportCard';

const WEEKDAY_MN = ['Ням', 'Дав', 'Мяг', 'Лха', 'Пүр', 'Баа', 'Бям'];
const WEEKDAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function getWeekdayLabel(dateStr: string, lang: Lang): string {
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return '';
  return (lang === 'en' ? WEEKDAY_EN : WEEKDAY_MN)[parsed.getDay()] ?? '';
}

interface ReportsViewProps {
  alerts: AlertItem[];
  aiReports?: AiIncidentReport[];
  generatingReportAlertId?: string | null;
  reportError?: string | null;
  preferredReportAlertId?: string | null;
  onClearPreferredReport?: () => void;
  onGenerateReport?: (alert: AlertItem) => void;
  onDeleteReport?: (alertId: string) => void;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  alerts,
  aiReports = [],
  generatingReportAlertId = null,
  reportError = null,
  preferredReportAlertId = null,
  onClearPreferredReport,
  onGenerateReport,
  onDeleteReport,
}) => {
  const { lang } = useLang();
  const [selectedReportAlertId, setSelectedReportAlertId] = useState<string>('');
  const [activePreviewAlertId, setActivePreviewAlertId] = useState<string>('');

  const dates = useMemo(() => {
    const sorted = [...alerts]
      .map((a) => a.timestamp.slice(0, 10))
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();
    const today = new Date().toISOString().slice(0, 10);
    return {
      min: sorted[0] ?? today,
      max: sorted[sorted.length - 1] ?? today,
    };
  }, [alerts]);

  const [startDate, setStartDate] = useState(dates.min);
  const [endDate, setEndDate] = useState(dates.max);
  const [hoveredDailyDate, setHoveredDailyDate] = useState<string | null>(null);
  const [hoveredWeeklyDate, setHoveredWeeklyDate] = useState<string | null>(null);

  useEffect(() => {
    setStartDate(dates.min);
    setEndDate(dates.max);
  }, [dates.min, dates.max]);

  useEffect(() => {
    if (alerts.length === 0) {
      setSelectedReportAlertId('');
      return;
    }
    if (!alerts.some((a) => a.alert_id === selectedReportAlertId)) {
      setSelectedReportAlertId(alerts[0].alert_id);
    }
  }, [alerts, selectedReportAlertId]);

  useEffect(() => {
    if (aiReports.length === 0) {
      setActivePreviewAlertId('');
      return;
    }
    if (!aiReports.some((r) => r.alert_id === activePreviewAlertId)) {
      setActivePreviewAlertId(aiReports[0].alert_id);
    }
  }, [aiReports, activePreviewAlertId]);

  useEffect(() => {
    if (!preferredReportAlertId) return;
    if (alerts.some((a) => a.alert_id === preferredReportAlertId)) {
      setSelectedReportAlertId(preferredReportAlertId);
    }
    if (aiReports.some((r) => r.alert_id === preferredReportAlertId)) {
      setActivePreviewAlertId(preferredReportAlertId);
      const timer = window.setTimeout(() => {
        document
          .getElementById('sentinel-print-report')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
      onClearPreferredReport?.();
      return () => window.clearTimeout(timer);
    }
  }, [preferredReportAlertId, alerts, aiReports, onClearPreferredReport]);

  const selectedAlertForReport =
    alerts.find((a) => a.alert_id === selectedReportAlertId) ?? alerts[0] ?? null;
  const activeAiReport =
    aiReports.find((r) => r.alert_id === activePreviewAlertId) ?? aiReports[0] ?? null;
  const isGeneratingSelected = Boolean(
    selectedAlertForReport && generatingReportAlertId === selectedAlertForReport.alert_id
  );

  const filtered = useMemo(
    () =>
      alerts.filter((a) => {
        const d = a.timestamp.slice(0, 10);
        return d >= startDate && d <= endDate;
      }),
    [alerts, startDate, endDate]
  );

  const stats = useMemo(
    () => ({
      total: filtered.length,
      pending: filtered.filter((a) => a.review_status === 'Шалгах шаардлагатай').length,
      verified: filtered.filter((a) => a.review_status === 'Баталгаажсан').length,
      falseAlerts: filtered.filter((a) => a.review_status === 'Буруу анхааруулга').length,
      high: filtered.filter((a) => a.risk_level === 'Өндөр').length,
      med: filtered.filter((a) => a.risk_level === 'Дунд').length,
      low: filtered.filter((a) => a.risk_level === 'Бага').length,
    }),
    [filtered]
  );

  const dailyBuckets = useMemo(() => {
    const map = new Map<
      string,
      {
        date: string;
        weekday: string;
        high: number;
        med: number;
        low: number;
        verified: number;
        falseCount: number;
        total: number;
      }
    >();
    filtered.forEach((a) => {
      const d = a.timestamp.slice(0, 10);
      if (!map.has(d)) {
        map.set(d, {
          date: d,
          weekday: getWeekdayLabel(d, lang),
          high: 0,
          med: 0,
          low: 0,
          verified: 0,
          falseCount: 0,
          total: 0,
        });
      }
      const row = map.get(d)!;
      row.total += 1;
      if (a.risk_level === 'Өндөр') row.high += 1;
      else if (a.risk_level === 'Дунд') row.med += 1;
      else row.low += 1;
      if (a.review_status === 'Баталгаажсан') row.verified += 1;
      if (a.review_status === 'Буруу анхааруулга') row.falseCount += 1;
    });
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [filtered, lang]);

  const weeklyBuckets = useMemo(() => dailyBuckets.slice(-7), [dailyBuckets]);
  const maxDaily = Math.max(1, ...dailyBuckets.map((b) => b.total));
  const maxWeekly = Math.max(1, ...weeklyBuckets.map((b) => b.total));

  const weeklySummary = useMemo(() => {
    if (weeklyBuckets.length === 0) return null;
    const sumTotal = weeklyBuckets.reduce((acc, b) => acc + b.total, 0);
    const sumVerified = weeklyBuckets.reduce((acc, b) => acc + b.verified, 0);
    const peak = [...weeklyBuckets].sort((a, b) => b.total - a.total)[0];
    const avg = (sumTotal / weeklyBuckets.length).toFixed(1);
    const verifiedPct = sumTotal > 0 ? Math.round((sumVerified / sumTotal) * 100) : 0;
    return { sumTotal, sumVerified, avg, verifiedPct, peak };
  }, [weeklyBuckets]);

  const handleDownloadCsv = () => {
    const headers =
      lang === 'en'
        ? [
            'Incident ID',
            'Timestamp',
            'Camera',
            'Zone',
            'Confidence',
            'Risk Level',
            'Status',
            'Behavior Summary',
            'Staff Notes',
          ]
        : [
            'ID',
            'Огноо цаг',
            'Камер',
            'Байршил',
            'PoseLift AI оноо',
            'Эрсдэл',
            'Шалгалтын төлөв',
            'Хөдөлгөөний товч',
            'Ажилтны тэмдэглэл',
          ];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = filtered.map((a) =>
      [
        a.alert_id,
        a.timestamp,
        a.camera_id,
        trText(a.camera_location, lang),
        a.ml_score,
        trRisk(a.risk_level, lang, false),
        trReviewStatus(a.review_status, lang),
        trText(a.movement_summary, lang),
        trText(a.employee_notes, lang),
      ]
        .map(esc)
        .join(',')
    );
    const csv = '\uFEFF' + [headers.map(esc).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sentinel_ai_report_${startDate}_${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <section aria-label={lang === 'en' ? 'Date Filter & Export' : 'Хугацааны шүүлтүүр ба экспорт'} className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
        <div>
          <label className="block text-xs font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
            {lang === 'en' ? 'Start date' : 'Эхлэх огноо'}
          </label>
          <input
            type="date"
            value={startDate}
            min={dates.min}
            max={dates.max}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
            {lang === 'en' ? 'End date' : 'Дуусах огноо'}
          </label>
          <input
            type="date"
            value={endDate}
            min={dates.min}
            max={dates.max}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
          />
        </div>
        <button
          type="button"
          disabled={filtered.length === 0}
          onClick={handleDownloadCsv}
          className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:bg-[#2a2926] dark:hover:bg-white hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-[0.98] disabled:opacity-45 disabled:hover:translate-y-0 disabled:hover:shadow-none py-2.5 px-5 text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-200 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          {lang === 'en' ? 'Export CSV' : 'CSV тайлан татах'}
        </button>
      </section>

      <section aria-label={lang === 'en' ? 'Summary Metrics' : 'Үндсэн үзүүлэлт'} className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          {
            label: lang === 'en' ? 'Total Incidents' : 'Нийт анхааруулга',
            val: stats.total,
            tone: 'text-[#161616] dark:text-[#efece6]',
          },
          {
            label: lang === 'en' ? 'Needs Review' : 'Шалгагдаагүй',
            val: stats.pending,
            tone: 'text-[#9c6b16] dark:text-[#ebdb78]',
          },
          {
            label: lang === 'en' ? 'Confirmed' : 'Баталгаажсан',
            val: stats.verified,
            tone: 'text-[#237a4b] dark:text-[#5fb477]',
          },
          {
            label: lang === 'en' ? 'False Alerts' : 'Буруу анхааруулга',
            val: stats.falseAlerts,
            tone: 'text-[#65635e] dark:text-[#8e8c87]',
          },
        ].map((m) => (
          <article
            key={m.label}
            className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] px-5 py-4"
          >
            <h2 className="text-xs font-medium text-[#65635e] dark:text-[#8e8c87]">{m.label}</h2>
            <p className={`font-mono-tabular text-3xl font-semibold mt-1.5 ${m.tone}`}>{m.val}</p>
          </article>
        ))}
      </section>

      <section aria-label={lang === 'en' ? 'Daily and Risk Breakdown' : 'Өдөр ба эрсдэлийн задаргаа'} className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Daily Chart with Interactive Hover Tooltip */}
        <article className="lg:col-span-7 rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
              {lang === 'en' ? 'Daily Incident Breakdown' : 'Өдрийн анхааруулгын статистик'}
            </h3>
            <div className="flex items-center gap-3 text-[11px] text-[#65635e] dark:text-[#8e8c87]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#ed5145]" />
                {lang === 'en' ? 'High' : 'Өндөр'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#ebdb78]" />
                {lang === 'en' ? 'Medium' : 'Дунд'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#161616] dark:bg-[#efece6]" />
                {lang === 'en' ? 'Low' : 'Бага'}
              </span>
            </div>
          </div>

          {dailyBuckets.length === 0 ? (
            <div className="rounded-[14px] border border-dashed border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] py-10 px-4 text-center text-xs text-[#65635e] dark:text-[#8e8c87]">
              {lang === 'en'
                ? 'No incidents logged for this date range.'
                : 'Сонгосон хугацаанд анхааруулга бүртгэгдээгүй байна.'}
            </div>
          ) : (
            <div className="space-y-2">
              {dailyBuckets.map((b) => {
                const isHovered = hoveredDailyDate === b.date;
                return (
                  <div
                    key={b.date}
                    onMouseEnter={() => setHoveredDailyDate(b.date)}
                    onMouseLeave={() => setHoveredDailyDate(null)}
                    className={`relative flex items-center gap-3 text-xs rounded-[12px] px-2.5 py-1.5 transition-colors cursor-default ${
                      isHovered ? 'bg-[#f7f5f0] dark:bg-[#161616]' : ''
                    }`}
                  >
                    <time className="font-mono-tabular text-[#5e5c57] dark:text-[#bfbcb7] w-24 shrink-0">
                      {b.date}
                    </time>
                    <div className="flex-1 h-4 bg-[#f7f5f0] dark:bg-[#161616] rounded-full overflow-hidden flex border border-[#e7e4de] dark:border-[#262523]">
                      {b.high > 0 && (
                        <div
                          style={{ width: `${(b.high / maxDaily) * 100}%` }}
                          className="bg-[#ed5145] h-full transition-all"
                        />
                      )}
                      {b.med > 0 && (
                        <div
                          style={{ width: `${(b.med / maxDaily) * 100}%` }}
                          className="bg-[#ebdb78] h-full transition-all"
                        />
                      )}
                      {b.low > 0 && (
                        <div
                          style={{ width: `${(b.low / maxDaily) * 100}%` }}
                          className="bg-[#161616] dark:bg-[#efece6] h-full transition-all"
                        />
                      )}
                    </div>
                    <span className="font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6] w-6 text-right">
                      {b.total}
                    </span>

                    {/* Hover Tooltip Popover */}
                    {isHovered && (
                      <div className="absolute right-8 -top-2 -translate-y-full z-20 w-56 rounded-[14px] border border-[#d7d3ca] dark:border-[#3d3b38] bg-[#ffffff] dark:bg-[#181816] p-3 shadow-xl pointer-events-none space-y-1.5 text-[11px]">
                        <div className="flex items-center justify-between border-b border-[#e7e4de] dark:border-[#262523] pb-1.5 font-semibold text-[#161616] dark:text-[#efece6]">
                          <span className="font-mono-tabular">
                            {b.date} ({b.weekday})
                          </span>
                          <span className="font-mono-tabular">
                            {lang === 'en' ? 'Total' : 'Нийт'}: {b.total}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[#5e5c57] dark:text-[#bfbcb7]">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-[#ed5145]" />
                            {trRisk('Өндөр', lang)}
                          </span>
                          <strong className="font-mono-tabular text-[#ba3d2c] dark:text-[#ed5145]">
                            {b.high}
                          </strong>
                        </div>
                        <div className="flex items-center justify-between text-[#5e5c57] dark:text-[#bfbcb7]">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-[#ebdb78]" />
                            {trRisk('Дунд', lang)}
                          </span>
                          <strong className="font-mono-tabular text-[#9c6b16] dark:text-[#ebdb78]">
                            {b.med}
                          </strong>
                        </div>
                        <div className="flex items-center justify-between text-[#5e5c57] dark:text-[#bfbcb7]">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-[#161616] dark:bg-[#efece6]" />
                            {trRisk('Бага', lang)}
                          </span>
                          <strong className="font-mono-tabular text-[#161616] dark:text-[#efece6]">
                            {b.low}
                          </strong>
                        </div>
                        <div className="pt-1 border-t border-[#e7e4de] dark:border-[#262523] flex items-center justify-between text-[#237a4b] dark:text-[#5fb477]">
                          <span>{lang === 'en' ? 'Confirmed' : 'Баталгаажсан'}</span>
                          <strong className="font-mono-tabular">{b.verified}</strong>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </article>

        <article className="lg:col-span-5 rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-5">
          <h3 className="text-sm font-semibold text-[#161616] dark:text-[#efece6] mb-4">
            {lang === 'en' ? 'Incidents by Risk Level' : 'Эрсдэлийн түвшний тархалт'}
          </h3>
          <div className="space-y-4">
            {[
              { label: trRisk('Өндөр', lang), count: stats.high, color: 'bg-[#ed5145]' },
              { label: trRisk('Дунд', lang), count: stats.med, color: 'bg-[#ebdb78]' },
              {
                label: trRisk('Бага', lang),
                count: stats.low,
                color: 'bg-[#161616] dark:bg-[#efece6]',
              },
            ].map((item) => {
              const pct = stats.total ? Math.round((item.count / stats.total) * 100) : 0;
              return (
                <div key={item.label}>
                  <div className="flex justify-between text-xs font-medium text-[#5e5c57] dark:text-[#bfbcb7] mb-1.5">
                    <span>{item.label}</span>
                    <span className="font-mono-tabular text-[#161616] dark:text-[#efece6]">
                      {item.count} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-[#f7f5f0] dark:bg-[#161616] rounded-full border border-[#e7e4de] dark:border-[#262523] overflow-hidden">
                    <div className={`h-full ${item.color}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </article>
      </section>

      {/* Clear Comparative Weekly Trend Bar Chart */}
      <section aria-label={lang === 'en' ? '7-Day Incident Trend' : 'Долоо хоногийн чиг хандлага'} className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
              {lang === 'en' ? '7-Day Incident Trend' : 'Долоо хоногийн чиг хандлага'}
            </h3>
            <p className="text-xs text-[#65635e] dark:text-[#8e8c87] mt-0.5">
              {lang === 'en'
                ? 'Daily breakdown of total flags, high-risk events, and confirmed incidents'
                : 'Өдөр бүрийн нийт илэрсэн тохиолдол, өндөр эрсдэл болон баталгаажсан тохиолдлын харьцуулалт'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#65635e] dark:text-[#8e8c87]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#161616] dark:bg-[#efece6]" />
              {lang === 'en' ? 'Total' : 'Нийт анхааруулга'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#ed5145]" />
              {trRisk('Өндөр', lang)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#237a4b] dark:bg-[#5fb477]" />
              {lang === 'en' ? 'Confirmed' : 'Баталгаажсан'}
            </span>
          </div>
        </div>

        {weeklyBuckets.length === 0 || !weeklySummary ? (
          <div className="rounded-[14px] border border-dashed border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] py-10 px-4 text-center text-xs text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en'
              ? 'Not enough data to chart the 7-day trend.'
              : 'Долоо хоногийн чиг хандлага харуулах хангалттай өгөгдөл одоогоор алга байна.'}
          </div>
        ) : (
          <>
            {/* Summary strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-[12px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] px-3.5 py-2.5 flex items-center justify-between">
                <span className="text-[#65635e] dark:text-[#8e8c87]">
                  {lang === 'en' ? '7-day total' : '7 хоногийн нийт тохиолдол'}
                </span>
                <strong className="font-mono-tabular text-[#161616] dark:text-[#efece6]">
                  {weeklySummary.sumTotal}
                </strong>
              </div>
              <div className="rounded-[12px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] px-3.5 py-2.5 flex items-center justify-between">
                <span className="text-[#65635e] dark:text-[#8e8c87]">
                  {lang === 'en' ? 'Daily average' : 'Өдрийн дундаж'}
                </span>
                <strong className="font-mono-tabular text-[#161616] dark:text-[#efece6]">
                  {weeklySummary.avg} {lang === 'en' ? '/day' : 'тохиолдол/өдөр'}
                </strong>
              </div>
              <div className="rounded-[12px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] px-3.5 py-2.5 flex items-center justify-between">
                <span className="text-[#65635e] dark:text-[#8e8c87]">
                  {lang === 'en' ? 'Peak day' : 'Оргил өдөр'}
                </span>
                <strong className="font-mono-tabular text-[#ba3d2c] dark:text-[#ed5145]">
                  {weeklySummary.peak.date.slice(5)} ({weeklySummary.peak.weekday}) ·{' '}
                  {weeklySummary.peak.total}
                </strong>
              </div>
            </div>

            {/* Vertical grouped bar chart */}
            <div className="rounded-[16px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] p-4 pt-6">
              <div className="h-44 flex items-end justify-between gap-2 sm:gap-4 border-b border-[#d7d3ca] dark:border-[#2b2a28] pb-2">
                {weeklyBuckets.map((b) => {
                  const totalH = Math.max(8, Math.round((b.total / maxWeekly) * 100));
                  const highH = b.high > 0 ? Math.max(8, Math.round((b.high / maxWeekly) * 100)) : 0;
                  const verifiedH =
                    b.verified > 0 ? Math.max(8, Math.round((b.verified / maxWeekly) * 100)) : 0;
                  const isHovered = hoveredWeeklyDate === b.date;

                  return (
                    <div
                      key={b.date}
                      onMouseEnter={() => setHoveredWeeklyDate(b.date)}
                      onMouseLeave={() => setHoveredWeeklyDate(null)}
                      className={`relative flex-1 h-full flex flex-col justify-end items-center rounded-[10px] px-1 transition-colors cursor-default ${
                        isHovered ? 'bg-[#ffffff]/70 dark:bg-[#22211e]' : ''
                      }`}
                    >
                      {isHovered && (
                        <div className="absolute -top-2 -translate-y-full z-20 w-44 rounded-[12px] border border-[#d7d3ca] dark:border-[#3d3b38] bg-[#ffffff] dark:bg-[#181816] p-2.5 shadow-xl pointer-events-none text-[11px] space-y-1">
                          <div className="font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6] border-b border-[#e7e4de] dark:border-[#262523] pb-1">
                            {b.date} · {b.weekday}
                          </div>
                          <div className="flex justify-between text-[#5e5c57] dark:text-[#bfbcb7]">
                            <span>{lang === 'en' ? 'Total:' : 'Нийт:'}</span>
                            <strong className="font-mono-tabular text-[#161616] dark:text-[#efece6]">
                              {b.total}
                            </strong>
                          </div>
                          <div className="flex justify-between text-[#ba3d2c] dark:text-[#ed5145]">
                            <span>{trRisk('Өндөр', lang)}:</span>
                            <strong className="font-mono-tabular">{b.high}</strong>
                          </div>
                          <div className="flex justify-between text-[#237a4b] dark:text-[#5fb477]">
                            <span>{lang === 'en' ? 'Confirmed:' : 'Баталгаажсан:'}</span>
                            <strong className="font-mono-tabular">{b.verified}</strong>
                          </div>
                        </div>
                      )}

                      <div className="font-mono-tabular text-[10px] font-semibold text-[#161616] dark:text-[#efece6] mb-1">
                        {b.total}
                      </div>
                      <div className="w-full h-32 flex items-end justify-center gap-1 sm:gap-1.5">
                        <div
                          style={{ height: `${totalH}%` }}
                          className="w-2.5 sm:w-3.5 rounded-t bg-[#161616] dark:bg-[#efece6] transition-all"
                          title={`${lang === 'en' ? 'Total' : 'Нийт'}: ${b.total}`}
                        />
                        <div
                          style={{ height: `${highH}%` }}
                          className="w-2.5 sm:w-3.5 rounded-t bg-[#ed5145] transition-all"
                          title={`${trRisk('Өндөр', lang)}: ${b.high}`}
                        />
                        <div
                          style={{ height: `${verifiedH}%` }}
                          className="w-2.5 sm:w-3.5 rounded-t bg-[#237a4b] dark:bg-[#5fb477] transition-all"
                          title={`${lang === 'en' ? 'Confirmed' : 'Баталгаажсан'}: ${b.verified}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-between gap-2 sm:gap-4 pt-2 text-center">
                {weeklyBuckets.map((b) => (
                  <div key={b.date} className="flex-1 min-w-0">
                    <div className="font-mono-tabular text-[11px] font-medium text-[#161616] dark:text-[#efece6] truncate">
                      {b.date.slice(5)}
                    </div>
                    <div className="text-[10px] text-[#65635e] dark:text-[#8e8c87]">{b.weekday}</div>
                  </div>
                ))}
              </div>
            </div>

            {lang === 'en' ? (
              <p className="text-xs text-[#5e5c57] dark:text-[#bfbcb7]">
                Summary: Over the past {weeklyBuckets.length} days, Sentinel AI flagged{' '}
                <strong className="text-[#161616] dark:text-[#efece6]">{weeklySummary.sumTotal}</strong>{' '}
                incidents, with{' '}
                <strong className="text-[#237a4b] dark:text-[#5fb477]">
                  {weeklySummary.sumVerified} ({weeklySummary.verifiedPct}%)
                </strong>{' '}
                confirmed during staff review.
              </p>
            ) : (
              <p className="text-xs text-[#5e5c57] dark:text-[#bfbcb7]">
                Дүгнэлт: Сүүлийн {weeklyBuckets.length} өдөрт нийт{' '}
                <strong className="text-[#161616] dark:text-[#efece6]">{weeklySummary.sumTotal}</strong>{' '}
                анхааруулга бүртгэгдэж, үүнээс{' '}
                <strong className="text-[#237a4b] dark:text-[#5fb477]">
                  {weeklySummary.sumVerified} ({weeklySummary.verifiedPct}%)
                </strong>{' '}
                нь ажилтны шалгалтаар баталгаажсан байна.
              </p>
            )}
          </>
        )}
      </section>

      {onGenerateReport && (
        <section
          aria-label={lang === 'en' ? 'AI Incident Report Generator' : 'AI тайлан үүсгэгч'}
          className="space-y-4"
        >
          <div className="no-print rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#161616] dark:text-[#efece6] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#65635e] dark:text-[#8e8c87]" />
                  <span>
                    {lang === 'en'
                      ? 'AI-Generated Incident Report (Gemini API)'
                      : 'AI тайлан үүсгэх (Gemini API)'}
                  </span>
                </h2>
                <p className="mt-1 text-xs text-[#65635e] dark:text-[#8e8c87] max-w-[68ch]">
                  {lang === 'en'
                    ? 'Pick an alert and get a short, plain-language summary you can copy or download as PDF.'
                    : 'Үйл явдал сонгоод хэн ч уншаад ойлгох энгийн тайлан үүсгэж, PDF болгон татаж авна.'}
                </p>
              </div>
              {aiReports.length > 0 && (
                <span className="font-mono-tabular text-[11px] font-semibold text-[#65635e] dark:text-[#8e8c87]">
                  {aiReports.length} {lang === 'en' ? 'saved' : 'тайлан'}
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
              <div className="flex-1 min-w-0">
                <label className="block text-xs font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
                  {lang === 'en' ? 'Select incident' : 'Үйл явдал сонгох'}
                </label>
                <select
                  value={selectedReportAlertId}
                  onChange={(e) => setSelectedReportAlertId(e.target.value)}
                  disabled={alerts.length === 0 || Boolean(generatingReportAlertId)}
                  className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
                >
                  {alerts.length === 0 ? (
                    <option value="">
                      {lang === 'en' ? 'No incidents available' : 'Одоогоор үйл явдал алга байна'}
                    </option>
                  ) : (
                    alerts.map((a) => (
                      <option key={a.alert_id} value={a.alert_id}>
                        {a.alert_id} — {a.timestamp} · {a.camera_id} (
                        {Math.round(a.ml_score * 100)}%, {trRisk(a.risk_level, lang, false)})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <button
                type="button"
                disabled={!selectedAlertForReport || Boolean(generatingReportAlertId)}
                onClick={() => {
                  if (!selectedAlertForReport) return;
                  setActivePreviewAlertId(selectedAlertForReport.alert_id);
                  onGenerateReport(selectedAlertForReport);
                }}
                className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:bg-[#2a2926] dark:hover:bg-white hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:scale-[0.98] disabled:opacity-45 disabled:hover:translate-y-0 disabled:hover:shadow-none py-2.5 px-5 text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-200 cursor-pointer"
              >
                {isGeneratingSelected ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{lang === 'en' ? 'Generating...' : 'Үүсгэж байна...'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>{lang === 'en' ? 'Generate Report' : 'Тайлан үүсгэх'}</span>
                  </>
                )}
              </button>
            </div>

            {reportError && (
              <div className="flex items-start gap-2 rounded-[12px] border border-[#f5c2c0] bg-[#fef3f2] dark:border-[#5e2926] dark:bg-[#231211] px-3.5 py-2.5 text-xs text-[#b42318] dark:text-[#f89b94]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{reportError}</span>
              </div>
            )}

            {aiReports.length > 0 && (
              <div className="pt-3 border-t border-[#e7e4de] dark:border-[#262523] space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#65635e] dark:text-[#8e8c87]">
                  {lang === 'en' ? 'Generated Reports' : 'Үүсгэсэн тайлангууд'}
                </div>
                <div className="flex flex-wrap gap-2">
                  {aiReports.map((r) => {
                    const isActive = activeAiReport?.alert_id === r.alert_id;
                    return (
                      <button
                        key={r.alert_id}
                        type="button"
                        onClick={() => setActivePreviewAlertId(r.alert_id)}
                        className={`inline-flex items-center gap-1.5 rounded-[10px] border px-3 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                          isActive
                            ? 'border-[#161616] bg-[#161616] text-[#efece6] dark:border-[#efece6] dark:bg-[#efece6] dark:text-[#161616]'
                            : 'border-[#d7d3ca] bg-[#f7f5f0] text-[#161616] hover:border-[#8e8c87] dark:border-[#302f2f] dark:bg-[#161616] dark:text-[#efece6]'
                        }`}
                      >
                        <FileText className="w-3 h-3" />
                        <span className="font-mono-tabular">{r.alert_id}</span>
                        <span className="opacity-70">· {r.detection.camera_id}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {activeAiReport && (
            <AiReportCard
              report={activeAiReport}
              printable
              regenerating={generatingReportAlertId === activeAiReport.alert_id}
              onRegenerate={() => {
                const target = alerts.find((a) => a.alert_id === activeAiReport.alert_id);
                if (target) onGenerateReport(target);
              }}
              onDelete={onDeleteReport ? () => onDeleteReport(activeAiReport.alert_id) : undefined}
            />
          )}
        </section>
      )}
    </div>
  );
};
