import React from 'react';
import { ReviewStatus, RiskLevel } from '../data/mockData';

export const RiskBadge: React.FC<{ risk: RiskLevel }> = ({ risk }) => {
  const colorClass =
    risk === 'Өндөр'
      ? 'text-[#ba3d2c] dark:text-[#ed5145]'
      : risk === 'Дунд'
        ? 'text-[#9c6b16] dark:text-[#ebdb78]'
        : 'text-[#5e5c57] dark:text-[#bfbcb7]';

  const label =
    risk === 'Өндөр' ? 'Өндөр эрсдэл' : risk === 'Дунд' ? 'Дунд эрсдэл' : 'Бага эрсдэл';

  return (
    <span className={`inline-flex items-center text-[11px] font-semibold whitespace-nowrap ${colorClass}`}>
      {label}
    </span>
  );
};

export const StatusBadge: React.FC<{ status: ReviewStatus }> = ({ status }) => {
  const colorClass =
    status === 'Баталгаажсан'
      ? 'text-[#237a4b] dark:text-[#5fb477]'
      : status === 'Шалгах шаардлагатай'
        ? 'text-[#9c6b16] dark:text-[#ebdb78]'
        : 'text-[#65635e] dark:text-[#8e8c87]';

  return (
    <span className={`inline-flex items-center text-[11px] font-semibold whitespace-nowrap ${colorClass}`}>
      {status}
    </span>
  );
};
