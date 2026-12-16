import React from 'react';
import { ReviewStatus, RiskLevel } from '../data/mockData';
import { trReviewStatus, trRisk, useLang } from '../lib/i18n';

export const RiskBadge: React.FC<{ risk: RiskLevel }> = ({ risk }) => {
  const { lang } = useLang();
  const colorClass =
    risk === 'Өндөр'
      ? 'text-[#ba3d2c] dark:text-[#ed5145]'
      : risk === 'Дунд'
        ? 'text-[#9c6b16] dark:text-[#ebdb78]'
        : 'text-[#5e5c57] dark:text-[#bfbcb7]';

  return (
    <span className={`inline-flex items-center text-[11px] font-semibold whitespace-nowrap ${colorClass}`}>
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
