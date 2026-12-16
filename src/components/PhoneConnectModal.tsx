import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, RefreshCw, Smartphone, X } from 'lucide-react';
import { useLang } from '../lib/i18n';
import { QrCodeSvg } from './QrCodeSvg';

interface PhoneConnectModalProps {
  open: boolean;
  phoneLiveConnected: boolean;
  phoneDeviceName: string;
  phonePairingCode: string;
  phoneQrUrl: string;
  phonePublicOrigin: string;
  phoneLiveStream: MediaStream | null;
  phoneLiveFrameUrl: string | null;
  phonePairingNote: string | null;
  onPublicOriginChange: (url: string) => void;
  onGenerateCode: () => void;
  onCheckStatus: () => void;
  onOpenMonitoring: () => void;
  onClose: () => void;
}

export const PhoneConnectModal: React.FC<PhoneConnectModalProps> = ({
  open,
  phoneLiveConnected,
  phoneDeviceName,
  phonePairingCode,
  phoneQrUrl,
  phonePublicOrigin,
  phoneLiveStream,
  phoneLiveFrameUrl,
  phonePairingNote,
  onPublicOriginChange,
  onGenerateCode,
  onCheckStatus,
  onOpenMonitoring,
  onClose,
}) => {
  const { lang } = useLang();
  const [linkCopied, setLinkCopied] = useState(false);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0 }}
      className="z-[9999] bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'en' ? 'Pair Phone Camera' : 'Утасны камер холбох'}
    >
      <div className="w-full max-w-[560px] max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2.5rem)] overflow-y-auto rounded-[24px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 sm:p-5 space-y-3 shadow-2xl">
        <div className="flex items-center justify-between pb-2.5 border-b border-[#e7e4de] dark:border-[#262523]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#161616] dark:text-[#efece6]">
            <Smartphone className="w-4 h-4" />
            <span>{lang === 'en' ? 'Pair a Phone Camera' : 'Утасны камер шууд холбох'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#65635e] dark:text-[#8e8c87] hover:text-[#161616] dark:hover:text-[#efece6] hover:bg-[#f7f5f0] dark:hover:bg-[#161616] cursor-pointer"
            aria-label={lang === 'en' ? 'Close' : 'Хаах'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] px-3.5 py-2 text-xs">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                phoneLiveConnected ? 'bg-[#5fb477] animate-pulse' : 'bg-[#8e8c87]'
              }`}
            />
            <span className="font-medium text-[#161616] dark:text-[#efece6]">
              {phoneLiveConnected
                ? lang === 'en'
                  ? `Paired: ${phoneDeviceName} (Live)`
                  : `Холбогдсон: ${phoneDeviceName} (Шууд)`
                : lang === 'en'
                  ? 'Waiting for phone to connect...'
                  : 'Утасны холболт хүлээж байна...'}
            </span>
          </div>
          <span className="font-mono-tabular text-[11px] text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en' ? 'Channel: CAM-MOBILE' : 'Суваг: CAM-MOBILE'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="bg-[#f7f5f0] dark:bg-[#161616] border border-[#e7e4de] dark:border-[#262523] rounded-[16px] p-3 flex flex-col items-center justify-center text-center">
            <div className="text-xs font-semibold text-[#161616] dark:text-[#efece6] mb-2">
              {lang === 'en' ? 'Scan QR Code' : 'QR кодоор шууд нээх'}
            </div>
            <QrCodeSvg value={phoneQrUrl} size={136} />
            <div className="text-[11px] text-[#65635e] dark:text-[#8e8c87] mt-2">
              {lang === 'en' ? 'Point your phone camera here' : 'Утасны камераараа уншуулна уу'}
            </div>
          </div>

          <div className="bg-[#f7f5f0] dark:bg-[#161616] border border-[#e7e4de] dark:border-[#262523] rounded-[16px] p-3 flex flex-col justify-between text-center gap-2">
            <div>
              <div className="text-xs font-semibold text-[#161616] dark:text-[#efece6] mb-1.5">
                {lang === 'en' ? '6-Digit Pairing Code' : '6 оронтой холболтын код'}
              </div>
              <div className="font-mono-tabular text-2xl font-bold tracking-[0.18em] text-[#161616] dark:text-[#efece6] bg-[#ffffff] dark:bg-[#111110] border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] px-3 py-2">
                {phonePairingCode.slice(0, 3)} {phonePairingCode.slice(3)}
              </div>
            </div>

            <div className="space-y-1.5 text-left">
              <label className="block text-[10px] font-medium text-[#65635e] dark:text-[#8e8c87]">
                {lang === 'en'
                  ? 'Pairing URL (embedded in QR):'
                  : 'Утасны холбогдох хаяг (QR доторх линк):'}
              </label>
              <input
                type="text"
                value={phonePublicOrigin}
                onChange={(e) => onPublicOriginChange(e.target.value)}
                className="w-full px-2.5 py-1.5 text-[11px] font-mono-tabular border border-[#d7d3ca] dark:border-[#302f2f] rounded-[10px] bg-[#ffffff] dark:bg-[#111110] text-[#161616] dark:text-[#efece6]"
              />
              {phonePublicOrigin.includes('ais-dev-') && (
                <div className="text-[10px] leading-snug text-[#ba3d2c] dark:text-[#e6a23c]">
                  {lang === 'en' ? (
                    <>
                      Note: <code>ais-dev-*</code> is a private dev URL that won’t open on a phone.
                      Paste your Vercel or Shared App URL here instead.
                    </>
                  ) : (
                    <>
                      Анхаар: <code>ais-dev-*</code> нь хөгжүүлэгчийн хувийн хаяг тул утсан дээр
                      нээгдэхгүй. Энд Vercel эсвэл Shared App URL хаягаа бичнэ үү.
                    </>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(phoneQrUrl);
                  setLinkCopied(true);
                  window.setTimeout(() => setLinkCopied(false), 2000);
                }}
                className="w-full rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] hover:border-[#8e8c87] py-1.5 px-3 text-[11px] font-semibold text-[#161616] dark:text-[#efece6] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {linkCopied ? (
                  <>
                    <Check className="w-3 h-3 text-[#5fb477]" />
                    <span>{lang === 'en' ? 'Copied' : 'Линк хуулагдлаа'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>{lang === 'en' ? 'Copy link' : 'Холбох линк хуулах'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {phoneLiveConnected && (phoneLiveStream || phoneLiveFrameUrl) && (
          <div className="rounded-[14px] overflow-hidden border border-[#5fb477]/45 bg-black relative aspect-video max-h-[180px] mx-auto w-full">
            {phoneLiveFrameUrl ? (
              <img
                src={phoneLiveFrameUrl}
                alt={lang === 'en' ? 'Phone live camera' : 'Утасны шууд камер'}
                className="w-full h-full object-cover"
              />
            ) : null}
            <div className="absolute top-2 left-2.5 rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-mono-tabular text-[#5fb477] flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#ed5145] animate-pulse" />
              {lang === 'en' ? 'Streaming live' : 'Шууд дүрс ирж байна'}
            </div>
          </div>
        )}

        {phonePairingNote && (
          <div className="bg-[#237a4b]/10 border border-[#237a4b]/30 text-[#237a4b] dark:bg-[#5fb477]/10 dark:border-[#5fb477]/35 dark:text-[#5fb477] rounded-[12px] px-3 py-2 text-xs leading-snug">
            {phonePairingNote}
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={onGenerateCode}
            className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] py-2 px-3.5 text-xs font-semibold text-[#161616] dark:text-[#efece6] flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'Refresh Code' : 'Шинэ код / QR'}</span>
          </button>
          {phoneLiveConnected ? (
            <button
              type="button"
              onClick={onOpenMonitoring}
              className="flex-1 rounded-full bg-[#237a4b] dark:bg-[#5fb477] text-white dark:text-[#040503] hover:opacity-90 py-2 px-4 text-xs font-semibold transition-opacity cursor-pointer"
            >
              {lang === 'en' ? 'Open Live Monitor' : 'Хяналт руу орж шууд үзэх'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onCheckStatus}
              className="flex-1 rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 py-2 px-4 text-xs font-semibold transition-opacity cursor-pointer"
            >
              {lang === 'en' ? 'Check Status' : 'Төлөв шалгах'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] py-2 px-4 text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-colors cursor-pointer"
          >
            {lang === 'en' ? 'Close' : 'Хаах'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
