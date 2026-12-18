import React from 'react';
import { ReviewStatus, RiskLevel } from '../data/mockData';
import { trReviewStatus, trRisk, useLang } from '../lib/i18n';

export function getRiskTextClass(risk: RiskLevel): string {
  if (risk === 'Өндөр') return 'text-[#b42318] dark:text-[#f89b94]';
  if (risk === 'Дунд') return 'text-[#8a5d0e] dark:text-[#f0d97a]';
  return 'text-[#1f6b41] dark:text-[#6fd193]';
}

export function getRiskSurfaceClass(risk: RiskLevel, hover = false): string {
  if (risk === 'Өндөр') {
    return hover
      ? 'bg-[#fef3f2] hover:bg-[#fde8e6] dark:bg-[#231211] dark:hover:bg-[#2e1615]'
      : 'border-[#f5c2c0] bg-[#fef3f2] dark:border-[#5e2926] dark:bg-[#231211]';
  }
  if (risk === 'Дунд') {
    return hover
      ? 'bg-[#fef9ec] hover:bg-[#fdf2d5] dark:bg-[#211a0b] dark:hover:bg-[#2d230e]'
      : 'border-[#ecd496] bg-[#fef9ec] dark:border-[#5a4718] dark:bg-[#211a0b]';
  }
  return hover
    ? 'bg-[#f1faf4] hover:bg-[#e3f5ea] dark:bg-[#0e1f16] dark:hover:bg-[#142b1f]'
    : 'border-[#b7dec5] bg-[#f1faf4] dark:border-[#234d35] dark:bg-[#0e1f16]';
}

export const RiskBadge: React.FC<{ risk: RiskLevel }> = ({ risk }) => {
  const { lang } = useLang();
  const colorClass =
    risk === 'Өндөр'
      ? 'border-[#f5c2c0] bg-[#fdecec] text-[#b42318] dark:border-[#7a2e2b] dark:bg-[#3a1615] dark:text-[#f89b94]'
      : risk === 'Дунд'
        ? 'border-[#ecd496] bg-[#fef7e0] text-[#8a5d0e] dark:border-[#6e5619] dark:bg-[#33270e] dark:text-[#f0d97a]'
        : 'border-[#b7dec5] bg-[#eaf7ef] text-[#1f6b41] dark:border-[#25543a] dark:bg-[#10291b] dark:text-[#6fd193]';

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${colorClass}`}
    >
      {trRisk(risk, lang)}
    </span>
  );
};

export const StatusBadge: React.FC<{ status: ReviewStatus }> = ({ status }) => {
  const { lang } = useLang();
  const colorClass =
    status === 'Баталгаажсан'
      ? 'text-[#237a4b] dark:text-[#5fb477]'
      : status === 'Шалгах шаардлагатай'
        ? 'rounded-md border border-[#f5c2c0] bg-[#fdecec] px-2 py-0.5 text-[#b42318] dark:border-[#7a2e2b] dark:bg-[#3a1615] dark:text-[#f89b94]'
        : 'text-[#65635e] dark:text-[#8e8c87]';

  return (
    <span className={`inline-flex items-center text-[11px] font-semibold whitespace-nowrap ${colorClass}`}>
      {trReviewStatus(status, lang)}
    </span>
  );
};
