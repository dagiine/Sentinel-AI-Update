import React, { useMemo, useState } from 'react';
import { Search, Upload } from 'lucide-react';
import { AlertItem, CameraItem, ReviewStatus } from '../data/mockData';
import { trReviewStatus, trRisk, trText, useLang } from '../lib/i18n';
import { RiskBadge } from './Badges';

interface AlertManagementViewProps {
  alerts: AlertItem[];
  cameras: CameraItem[];
  onOpenUpload: () => void;
  onOpenIncident: (alertId: string, cameraId: string) => void;
  onSaveReview: (
    alertId: string,
    status: ReviewStatus,
    notes: string
  ) => Promise<{ ok: boolean; msg: string }>;
}

const ALERT_FILTER_KEYS = [
  'Бүх төлөв',
  'Шалгах шаардлагатай',
  'Баталгаажсан',
  'Буруу анхааруулга',
  'Өндөр эрсдэл',
  'Дунд эрсдэл',
] as const;

export const AlertManagementView: React.FC<AlertManagementViewProps> = ({
  alerts,
  cameras,
  onOpenUpload,
  onOpenIncident,
  onSaveReview,
}) => {
  const { lang } = useLang();
  const [searchQuery, setSearchQuery] = useState('');
  const [cameraFilter, setCameraFilter] = useState<string>('Бүх камер');
  const [alertFilter, setAlertFilter] = useState<string>('Бүх төлөв');
  const [dateFilter, setDateFilter] = useState<string>('');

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

  return (
    <div className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12 py-8 space-y-5">
      <header className="flex flex-wrap justify-between items-end gap-3 pb-4 border-b border-[#d7d3ca] dark:border-[#262523]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en' ? 'Incident Triage' : 'Анхааруулгын удирдлага'}
          </p>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-medium tracking-[-0.04em] text-[#161616] dark:text-[#efece6]">
            {lang === 'en' ? 'Incident Log' : 'Анхааруулга'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en'
              ? 'Filter flagged incidents by camera, date, or status'
              : 'Шинэ болон өмнөх анхааруулгын жагсаалт — камер, огноо, төлөвөөр шүүх'}
          </span>
          <button
            type="button"
            onClick={onOpenUpload}
            className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'Analyze Video' : 'Бичлэг шалгах'}</span>
          </button>
        </div>
      </header>

      <section aria-label={lang === 'en' ? 'Filters' : 'Шүүлтүүр'} className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 grid grid-cols-1 md:grid-cols-4 gap-3.5">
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
              placeholder={lang === 'en' ? 'INC-2026-114 or CAM-02' : 'INC-2026-114 эсвэл CAM-02'}
              className="w-full pl-9 pr-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6] placeholder:text-[#8e8c87]"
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
            className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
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
            className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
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
            className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
          />
        </div>
      </section>

      <section aria-label={lang === 'en' ? 'Incidents Table' : 'Анхааруулгын хүснэгт'} className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#f7f5f0] dark:bg-[#161616] text-[#65635e] dark:text-[#8e8c87] border-b border-[#d7d3ca] dark:border-[#262523]">
              <tr>
                <th className="py-3 px-4 font-semibold">ID</th>
                <th className="py-3 px-4 font-semibold">{lang === 'en' ? 'Date & Time' : 'Огноо, цаг'}</th>
                <th className="py-3 px-4 font-semibold">{lang === 'en' ? 'Camera' : 'Камер'}</th>
                <th className="py-3 px-4 font-semibold">{lang === 'en' ? 'Confidence' : 'AI'}</th>
                <th className="py-3 px-4 font-semibold">{lang === 'en' ? 'Risk' : 'Эрсдэл'}</th>
                <th className="py-3 px-4 font-semibold">{lang === 'en' ? 'Summary' : 'Тайлбар'}</th>
                <th className="py-3 px-4 font-semibold">{lang === 'en' ? 'Status' : 'Төлөв'}</th>
                <th className="py-3 px-4 font-semibold">{lang === 'en' ? 'Action' : 'Үйлдэл'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e7e4de] dark:divide-[#262523]">
              {filteredAlerts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 px-4 text-center text-[#65635e] dark:text-[#8e8c87]">
                    {alerts.length === 0
                      ? lang === 'en'
                        ? 'No incidents logged yet.'
                        : 'Одоогоор бүртгэгдсэн анхааруулга алга байна.'
                      : lang === 'en'
                        ? 'No incidents match your filters.'
                        : 'Шүүлтүүрт тохирох анхааруулга олдсонгүй.'}
                  </td>
                </tr>
              ) : (
                filteredAlerts.map((a) => {
                  const camName = trText(
                    a.camera_name ||
                      cameras.find((c) => c.camera_id === a.camera_id)?.name ||
                      `${a.camera_id} — ${a.camera_location}`,
                    lang
                  );
                  const isPending = a.review_status === 'Шалгах шаардлагатай';
                  return (
                    <tr
                      key={a.alert_id}
                      className={`transition-colors ${
                        isPending
                          ? 'bg-[#fef3f2] hover:bg-[#fde8e6] dark:bg-[#231211] dark:hover:bg-[#2e1615]'
                          : 'hover:bg-[#f7f5f0] dark:hover:bg-[#161616]'
                      }`}
                    >
                      <td className="py-3 px-4 font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6] whitespace-nowrap">
                        {a.alert_id}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#65635e] dark:text-[#8e8c87] whitespace-nowrap">
                        <time>{a.timestamp}</time>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-medium text-[#161616] dark:text-[#efece6]">
                        {camName}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                        {Math.round(a.ml_score * 100)}%
                      </td>
                      <td className="py-3 px-4">
                        <RiskBadge risk={a.risk_level} />
                      </td>
                      <td className="py-3 px-4 max-w-sm text-[13px] font-medium leading-snug text-[#161616] dark:text-[#efece6]">
                        {trText(a.movement_summary, lang)}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={a.review_status}
                          onChange={(e) =>
                            onSaveReview(a.alert_id, e.target.value as ReviewStatus, a.employee_notes)
                          }
                          className={`px-2.5 py-1.5 text-[11px] border rounded-[10px] font-medium ${
                            isPending
                              ? 'border-[#f5c2c0] bg-[#fdecec] text-[#b42318] dark:border-[#7a2e2b] dark:bg-[#3a1615] dark:text-[#f89b94]'
                              : 'border-[#d7d3ca] bg-[#f7f5f0] text-[#161616] dark:border-[#302f2f] dark:bg-[#161616] dark:text-[#efece6]'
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
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onOpenIncident(a.alert_id, a.camera_id)}
                          className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 px-3.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-opacity cursor-pointer"
                        >
                          {lang === 'en' ? 'Review' : 'Шалгах'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
