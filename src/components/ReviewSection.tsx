import React, { useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, AlertCircle } from 'lucide-react';
import { AlertItem, ReviewStatus } from '../data/mockData';
import { trReviewStatus, trText, useLang } from '../lib/i18n';
import { StatusBadge } from './Badges';

interface ReviewSectionProps {
  alert: AlertItem;
  defaultExpanded?: boolean;
  showHistory?: boolean;
  onSaveReview: (
    alertId: string,
    status: ReviewStatus,
    notes: string
  ) => Promise<{ ok: boolean; msg: string }>;
  onAfterSave?: () => void;
}

const REVIEW_OPTIONS: ReviewStatus[] = [
  'Шалгах шаардлагатай',
  'Баталгаажсан',
  'Буруу анхааруулга',
];

export const ReviewSection: React.FC<ReviewSectionProps> = ({
  alert,
  defaultExpanded = false,
  showHistory = false,
  onSaveReview,
  onAfterSave,
}) => {
  const { lang } = useLang();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [draftStatus, setDraftStatus] = useState<ReviewStatus>(alert.review_status);
  const [draftNotes, setDraftNotes] = useState<string>(alert.employee_notes);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    setDraftStatus(alert.review_status);
    setDraftNotes(alert.employee_notes);
  }, [alert.alert_id, alert.review_status, alert.employee_notes]);

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    const res = await onSaveReview(alert.alert_id, draftStatus, draftNotes.trim());
    setSaving(false);
    if (res.ok && onAfterSave) {
      onAfterSave();
      return;
    }
    setFeedback(res);
  };

  return (
    <div className="border border-[#d7d3ca] dark:border-[#302f2f] rounded-[20px] bg-[#ffffff] dark:bg-[#111110] overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-4 py-3 bg-[#f7f5f0] dark:bg-[#161616] hover:bg-[#e7e4de] dark:hover:bg-[#1f1e1c] flex items-center justify-between text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-colors cursor-pointer"
      >
        <span>{lang === 'en' ? 'Staff Review & Notes' : 'Ажилтны шалгалт ба тэмдэглэл'}</span>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-[#65635e] dark:text-[#8e8c87]" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[#65635e] dark:text-[#8e8c87]" />
        )}
      </button>

      {expanded && (
        <div className="p-4 space-y-3 border-t border-[#e7e4de] dark:border-[#262523]">
          {alert.reviewed_at && (
            <div className="text-xs text-[#237a4b] dark:text-[#5fb477]">
              <strong>{lang === 'en' ? 'Last reviewed:' : 'Сүүлд шалгасан:'}</strong>{' '}
              <span className="font-mono-tabular">{alert.reviewed_at}</span> ·{' '}
              {lang === 'en' ? 'Status:' : 'Төлөв:'}{' '}
              <strong>{trReviewStatus(alert.review_status, lang)}</strong>
            </div>
          )}

          {alert.employee_notes && (
            <div className="text-xs text-[#5e5c57] dark:text-[#bfbcb7] bg-[#f7f5f0] dark:bg-[#161616] border border-[#e7e4de] dark:border-[#262523] rounded-[12px] px-3 py-2">
              <strong className="text-[#161616] dark:text-[#efece6]">
                {lang === 'en' ? 'Saved notes:' : 'Хадгалсан тэмдэглэл:'}
              </strong>{' '}
              {trText(alert.employee_notes, lang)}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-[#65635e] dark:text-[#8e8c87] mb-1.5">
              {lang === 'en' ? 'Review Status' : 'Шалгалтын төлөв'}
            </label>
            <select
              value={draftStatus}
              onChange={(e) => setDraftStatus(e.target.value as ReviewStatus)}
              className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
            >
              {REVIEW_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {trReviewStatus(opt, lang)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#65635e] dark:text-[#8e8c87] mb-1.5">
              {lang === 'en' ? 'Staff Notes' : 'Ажилтны тэмдэглэл'}
            </label>
            <textarea
              rows={2}
              value={draftNotes}
              onChange={(e) => setDraftNotes(e.target.value)}
              placeholder={
                lang === 'en'
                  ? 'Add your review outcome or incident notes...'
                  : 'Шалгалтын үр дүн болон нэмэлт тайлбарыг бичнэ үү...'
              }
              className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6] placeholder:text-[#8e8c87]"
            />
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="w-full py-2.5 px-4 rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 text-xs font-semibold disabled:opacity-60 transition-opacity cursor-pointer"
          >
            {saving
              ? lang === 'en'
                ? 'Saving...'
                : 'Хадгалж байна...'
              : lang === 'en'
                ? 'Save Review'
                : 'Тэмдэглэл хадгалах'}
          </button>

          {feedback && (
            <div
              className={`rounded-[12px] px-3 py-2 text-xs flex items-center gap-2 border ${
                feedback.ok
                  ? 'bg-[#237a4b]/10 border-[#237a4b]/30 text-[#237a4b] dark:bg-[#5fb477]/10 dark:border-[#5fb477]/35 dark:text-[#5fb477]'
                  : 'bg-[#ba3d2c]/10 border-[#ba3d2c]/30 text-[#ba3d2c] dark:bg-[#ed5145]/10 dark:border-[#ed5145]/35 dark:text-[#ed5145]'
              }`}
            >
              {feedback.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.msg}</span>
            </div>
          )}

          {showHistory && (
            <div className="pt-3 border-t border-[#e7e4de] dark:border-[#262523] space-y-2">
              <div className="text-xs font-semibold text-[#161616] dark:text-[#efece6]">
                {lang === 'en' ? 'Audit Trail' : 'Шалгалтын түүх'}
              </div>
              {alert.review_history.length === 0 ? (
                <div className="text-xs text-[#65635e] dark:text-[#8e8c87]">
                  {lang === 'en'
                    ? 'No staff actions logged yet.'
                    : 'Одоогоор шалгалтын түүх бүртгэгдээгүй байна.'}
                </div>
              ) : (
                alert.review_history.map((entry, idx) => (
                  <div
                    key={idx}
                    className="bg-[#f7f5f0] dark:bg-[#161616] border border-[#e7e4de] dark:border-[#262523] rounded-[12px] px-3 py-2 text-xs space-y-1"
                  >
                    <div className="flex justify-between items-center gap-2">
                      <span className="font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                        {entry.reviewed_at}
                      </span>
                      <StatusBadge status={entry.status} />
                    </div>
                    <div className="text-[#65635e] dark:text-[#8e8c87]">
                      {lang === 'en' ? 'Reviewed by:' : 'Шалгасан:'}{' '}
                      {trText(entry.reviewed_by, lang)}
                    </div>
                    <div className="text-[#161616] dark:text-[#efece6]">
                      {entry.notes
                        ? trText(entry.notes, lang)
                        : lang === 'en'
                          ? 'No notes added'
                          : 'Тэмдэглэл оруулаагүй'}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
