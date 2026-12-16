import React from 'react';
import { createPortal } from 'react-dom';
import { Trash2, X } from 'lucide-react';
import { useLang } from '../lib/i18n';

interface DeleteCameraModalProps {
  cameraName: string | null;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const DeleteCameraModal: React.FC<DeleteCameraModalProps> = ({
  cameraName,
  deleting,
  onCancel,
  onConfirm,
}) => {
  const { lang } = useLang();

  if (!cameraName || typeof document === 'undefined') return null;

  return createPortal(
    <div
      style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0 }}
      className="z-[9999] bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'en' ? 'Remove camera confirmation' : 'Камер устгах баталгаажуулалт'}
    >
      <div className="w-full max-w-[420px] max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2.5rem)] overflow-y-auto rounded-[24px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-5 sm:p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between pb-2.5 border-b border-[#e7e4de] dark:border-[#262523]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#ba3d2c] dark:text-[#ed5145]">
            <Trash2 className="w-4 h-4" />
            <span>{lang === 'en' ? 'Remove Camera?' : 'Камер устгах уу?'}</span>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className="p-1.5 rounded-full text-[#65635e] dark:text-[#8e8c87] hover:text-[#161616] dark:hover:text-[#efece6] hover:bg-[#f7f5f0] dark:hover:bg-[#161616] cursor-pointer"
            aria-label={lang === 'en' ? 'Close' : 'Хаах'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1.5 text-xs text-[#5e5c57] dark:text-[#bfbcb7] leading-relaxed">
          <p className="text-sm font-medium text-[#161616] dark:text-[#efece6]">
            {lang === 'en'
              ? `Remove "${cameraName}" from your store?`
              : `Та «${cameraName}» камерыг устгахдаа итгэлтэй байна уу?`}
          </p>
          <p>
            {lang === 'en'
              ? 'This camera will be disconnected from Live Monitoring. You can add it back anytime.'
              : 'Устгасны дараа энэ камерын суваг хяналтын жагсаалтаас хасагдах ба дахин бүртгэх шаардлагатай болно.'}
          </p>
        </div>

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className="flex-1 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] py-2.5 px-4 text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-colors cursor-pointer"
          >
            {lang === 'en' ? 'Cancel' : 'Цуцлах'}
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={onConfirm}
            className="flex-1 rounded-full bg-[#ba3d2c] dark:bg-[#ed5145] text-[#ffffff] hover:opacity-90 py-2.5 px-4 text-xs font-semibold disabled:opacity-60 transition-opacity cursor-pointer"
          >
            {deleting
              ? lang === 'en'
                ? 'Removing...'
                : 'Устгаж байна...'
              : lang === 'en'
                ? 'Remove'
                : 'Тийм, устгах'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
