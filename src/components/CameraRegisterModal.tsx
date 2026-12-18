import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, CheckCircle2, LogIn, Save, ShieldCheck, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import { RegisterCameraInput } from '../lib/firebase';
import { trCameraStatus, useLang } from '../lib/i18n';

interface CameraRegisterModalProps {
  open: boolean;
  user: User | null;
  suggestedCameraId: string;
  onClose: () => void;
  onOpenAuth: () => void;
  onRegisterCamera: (input: RegisterCameraInput) => Promise<{ ok: boolean; msg: string }>;
}

export const CameraRegisterModal: React.FC<CameraRegisterModalProps> = ({
  open,
  user,
  suggestedCameraId,
  onClose,
  onOpenAuth,
  onRegisterCamera,
}) => {
  const { lang } = useLang();
  const [cameraId, setCameraId] = useState(suggestedCameraId);
  const [location, setLocation] = useState('');
  const [sourceType, setSourceType] = useState<'rtsp' | 'webrtc' | 'usb'>('rtsp');
  const [streamUrl, setStreamUrl] = useState('');
  const [resolution, setResolution] = useState('1920x1080');
  const [fps, setFps] = useState(15);
  const [status, setStatus] = useState<'Онлайн' | 'Офлайн'>('Онлайн');
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ cameraId?: boolean; location?: boolean }>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedSuccessMsg, setSavedSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCameraId(suggestedCameraId);
      setFieldErrors({});
      setErrorMsg(null);
      setSavedSuccessMsg(null);
    }
  }, [open, suggestedCameraId]);

  if (!open || typeof document === 'undefined') return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const missingId = !cameraId.trim();
    const missingLocation = !location.trim();

    if (missingId || missingLocation) {
      setFieldErrors({ cameraId: missingId, location: missingLocation });
      setErrorMsg(
        lang === 'en'
          ? 'Please fill in the required fields marked with a red asterisk (*).'
          : 'Улаан одоор (*) тэмдэглэсэн заавал бөглөх талбаруудыг бөглөнө үү.'
      );
      return;
    }

    setFieldErrors({});
    setErrorMsg(null);
    setSubmitting(true);

    const res = await onRegisterCamera({
      cameraId: cameraId.trim(),
      location: location.trim(),
      sourceType,
      streamUrl: streamUrl.trim(),
      resolution,
      fps,
      status,
    });
    setSubmitting(false);

    if (res.ok) {
      setLocation('');
      setStreamUrl('');
      setSavedSuccessMsg(res.msg);
    } else {
      setErrorMsg(res.msg);
    }
  };

  return createPortal(
    <div
      style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0 }}
      className="z-[9999] bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'en' ? 'Add Camera' : 'Камер бүртгэх'}
    >
      <div className="w-full max-w-[540px] max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2.5rem)] overflow-y-auto rounded-[24px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 sm:p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-[#e7e4de] dark:border-[#262523]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#161616] dark:text-[#efece6]">
            <Camera className="w-4 h-4" />
            <span>{lang === 'en' ? 'Add New Camera' : 'Шинэ камер бүртгэх'}</span>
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

        {savedSuccessMsg ? (
          <div className="py-5 px-2 text-center space-y-4">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[#237a4b]/15 text-[#237a4b] dark:bg-[#5fb477]/15 dark:text-[#5fb477]">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-semibold text-[#161616] dark:text-[#efece6]">
                {lang === 'en' ? 'Camera Added' : 'Амжилттай бүртгэгдлээ'}
              </h3>
              <p className="text-xs text-[#5e5c57] dark:text-[#bfbcb7] leading-relaxed">
                {savedSuccessMsg}
              </p>
            </div>
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 py-2.5 px-8 text-xs font-semibold transition-opacity cursor-pointer"
              >
                {lang === 'en' ? 'Done' : 'Хаах'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
            {user ? (
              <div className="rounded-[14px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] px-3.5 py-2.5 flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-[#237a4b] dark:text-[#5fb477] font-medium">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{lang === 'en' ? 'Synced to your account' : 'Бүртгэлд хадгална'}</span>
                </span>
                <span className="font-semibold text-[#161616] dark:text-[#efece6] truncate max-w-[220px]">
                  {user.displayName || user.email}
                </span>
              </div>
            ) : (
              <div className="rounded-[14px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#5e5c57] dark:text-[#bfbcb7]">
                  <strong className="text-[#161616] dark:text-[#efece6]">
                    {lang === 'en' ? 'Demo Mode:' : 'Демо горим:'}
                  </strong>{' '}
                  {lang === 'en'
                    ? 'changes are temporary until you sign in.'
                    : 'түр бүртгэж турших боломжтой.'}
                </span>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="inline-flex items-center gap-1 font-semibold text-[#161616] dark:text-[#a5efd9] hover:underline cursor-pointer"
                >
                  <LogIn className="w-3 h-3" />
                  <span>{lang === 'en' ? 'Sign In to Save' : 'Нэвтрэх (Хадгалах)'}</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
                  {lang === 'en' ? 'Camera ID' : 'Камерын сувгийн ID'}{' '}
                  <span className="text-[#ba3d2c] dark:text-[#ed5145]">*</span>
                </label>
                <input
                  type="text"
                  maxLength={24}
                  value={cameraId}
                  onChange={(e) => {
                    setCameraId(e.target.value);
                    if (fieldErrors.cameraId && e.target.value.trim()) {
                      setFieldErrors((prev) => ({ ...prev, cameraId: false }));
                    }
                  }}
                  placeholder="CAM-01"
                  className={`w-full px-3 py-2 text-xs border rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6] font-mono-tabular transition-colors ${
                    fieldErrors.cameraId
                      ? 'border-[#ba3d2c] dark:border-[#ed5145] ring-1 ring-[#ba3d2c]/40 dark:ring-[#ed5145]/40'
                      : 'border-[#d7d3ca] dark:border-[#302f2f]'
                  }`}
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
                  {lang === 'en' ? 'Store Zone' : 'Байршил / Бүс'}{' '}
                  <span className="text-[#ba3d2c] dark:text-[#ed5145]">*</span>
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={location}
                  onChange={(e) => {
                    setLocation(e.target.value);
                    if (fieldErrors.location && e.target.value.trim()) {
                      setFieldErrors((prev) => ({ ...prev, location: false }));
                    }
                  }}
                  placeholder={lang === 'en' ? 'e.g. Checkout Lane 2' : 'Жишээ: 2-р касс'}
                  className={`w-full px-3 py-2 text-xs border rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6] transition-colors ${
                    fieldErrors.location
                      ? 'border-[#ba3d2c] dark:border-[#ed5145] ring-1 ring-[#ba3d2c]/40 dark:ring-[#ed5145]/40'
                      : 'border-[#d7d3ca] dark:border-[#302f2f]'
                  }`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
                  {lang === 'en' ? 'Connection Type' : 'Холболтын төрөл'}
                </label>
                <select
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value as 'rtsp' | 'webrtc' | 'usb')}
                  className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
                >
                  <option value="rtsp">{lang === 'en' ? 'IP / RTSP Camera' : 'IP / RTSP Камер'}</option>
                  <option value="webrtc">
                    {lang === 'en' ? 'Paired Phone (WebRTC)' : 'Утасны WebRTC Камер'}
                  </option>
                  <option value="usb">
                    {lang === 'en' ? 'USB / Computer Camera' : 'USB / Компьютерийн камер'}
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
                  {lang === 'en' ? 'Status' : 'Төлөв'}
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'Онлайн' | 'Офлайн')}
                  className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
                >
                  <option value="Онлайн">{trCameraStatus('Онлайн', lang)}</option>
                  <option value="Офлайн">{trCameraStatus('Офлайн', lang)}</option>
                </select>
              </div>
            </div>

            {sourceType === 'usb' ? (
              <div className="rounded-[12px] border border-[#237a4b]/30 dark:border-[#5fb477]/35 bg-[#237a4b]/8 dark:bg-[#5fb477]/10 px-3.5 py-2.5 text-[11px] leading-relaxed text-[#237a4b] dark:text-[#a5efd9]">
                {lang === 'en'
                  ? 'After saving, your browser will prompt for webcam permission and stream your computer camera live on this channel.'
                  : 'Хадгалах товч дармагц хөтөч таны компьютерийн камерыг асаах зөвшөөрөл асууж энэ суваг дээр шууд дамжуулна.'}
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
                  {lang === 'en'
                    ? 'Stream URL (RTSP / WebRTC, optional)'
                    : 'Урсгалын хаяг (RTSP / WebRTC URL, заавал биш)'}
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={streamUrl}
                  onChange={(e) => setStreamUrl(e.target.value)}
                  placeholder="rtsp://192.168.1.50:554/stream1"
                  className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6] font-mono-tabular"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
                  {lang === 'en' ? 'Resolution' : 'Нягтрал'}
                </label>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6] font-mono-tabular"
                >
                  <option value="1920x1080">1920×1080</option>
                  <option value="1280x720">1280×720</option>
                  <option value="2560x1440">2560×1440</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
                  {lang === 'en' ? 'Frame Rate (FPS)' : 'Шинжилгээний FPS'}
                </label>
                <select
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6] font-mono-tabular"
                >
                  <option value={5}>5 fps</option>
                  <option value={15}>15 fps</option>
                  <option value={25}>25 fps</option>
                  <option value={30}>30 fps</option>
                </select>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-[12px] px-3.5 py-2.5 text-xs bg-[#ba3d2c]/10 border border-[#ba3d2c]/30 text-[#ba3d2c] dark:bg-[#ed5145]/10 dark:border-[#ed5145]/35 dark:text-[#ed5145]">
                {errorMsg}
              </div>
            )}

            <div className="flex gap-2.5 pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 py-2.5 px-4 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60 transition-opacity cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {submitting
                    ? lang === 'en'
                      ? 'Saving...'
                      : 'Хадгалж байна...'
                    : lang === 'en'
                      ? 'Save'
                      : 'Хадгалах'}
                </span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] py-2.5 px-4 text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-colors cursor-pointer"
              >
                {lang === 'en' ? 'Close' : 'Хаах'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
};
