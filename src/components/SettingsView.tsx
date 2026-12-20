import React from 'react';
import {
  Camera,
  Cpu,
  Globe,
  Moon,
  Plus,
  RotateCcw,
  Sliders,
  Smartphone,
  Sun,
  Trash2,
  VideoOff,
} from 'lucide-react';
import { CameraItem, INITIAL_CAMERAS } from '../data/mockData';
import { trText, useLang } from '../lib/i18n';

interface SettingsViewProps {
  theme: 'dark' | 'light';
  isSignedIn?: boolean;
  cameras: CameraItem[];
  activeWebcamCameraId?: string | null;
  liveAiThreshold: number;
  settingsFeedback: { ok: boolean; msg: string } | null;
  onToggleTheme: () => void;
  onChangeLiveAiThreshold: (val: number) => void;
  onStartUsbCamera?: (cameraId: string) => void;
  onStopUsbCamera?: () => void;
  onResetDemo: () => void;
  onOpenRegister: () => void;
  onOpenPhoneDialog?: () => void;
  onUpdateCameraLocation: (cam: CameraItem, location: string) => void;
  onUpdateCameraStatus: (cam: CameraItem, status: 'Онлайн' | 'Офлайн') => void;
  onRequestDeleteCamera: (
    kind: 'registered' | 'demo',
    cameraId: string,
    docId?: string,
    name?: string
  ) => void;
}

const THRESHOLD_PRESETS = [
  {
    value: 0.35,
    pct: 35,
    titleMn: '35% — Өргөн хүрээтэй',
    titleEn: '35% — Broad',
    descMn:
      'Сэжигтэй байж болзошгүй үйлдлийг илүү олон илрүүлнэ. Анхааруулга харьцангуй их ирж болно.',
    descEn: 'Detects more potentially suspicious actions. Alerts may trigger more frequently.',
  },
  {
    value: 0.65,
    pct: 65,
    titleMn: '65% — Тэнцвэртэй',
    titleEn: '65% — Balanced',
    descMn:
      'Сэжигтэй үйлдлийг илрүүлэх болон шаардлагагүй анхааруулгыг багасгахыг хослуулна.',
    descEn: 'Balances catching suspicious activity while keeping false alerts low.',
  },
  {
    value: 0.85,
    pct: 85,
    titleMn: '85% — Өндөр шалгууртай',
    titleEn: '85% — Strict',
    descMn:
      'Зөвхөн сэжигтэй байх магадлал өндөртэй үйлдэлд анхааруулга өгнө. Зарим сэжигтэй үйлдлийг илрүүлэхгүй өнгөрч болзошгүй.',
    descEn: 'Only alerts on high-confidence suspicious actions. Some subtle cues may be missed.',
  },
] as const;

export const SettingsView: React.FC<SettingsViewProps> = ({
  theme,
  isSignedIn = false,
  cameras,
  activeWebcamCameraId = null,
  liveAiThreshold,
  settingsFeedback,
  onToggleTheme,
  onChangeLiveAiThreshold,
  onStartUsbCamera,
  onStopUsbCamera,
  onResetDemo,
  onOpenRegister,
  onOpenPhoneDialog,
  onUpdateCameraLocation,
  onUpdateCameraStatus,
  onRequestDeleteCamera,
}) => {
  const { lang, setLang } = useLang();

  const thresholdPct = Math.round(liveAiThreshold * 100);
  const activePresetValue = THRESHOLD_PRESETS.reduce((best, cur) =>
    Math.abs(cur.value - liveAiThreshold) < Math.abs(best.value - liveAiThreshold) ? cur : best
  ).value;

  return (
    <div className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12 py-8 space-y-5">
      <header className="flex flex-wrap justify-between items-end gap-2 pb-4 border-b border-[#d7d3ca] dark:border-[#262523]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en' ? 'Preferences' : 'Системийн тохиргоо'}
          </p>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-medium tracking-[-0.04em] text-[#161616] dark:text-[#efece6]">
            {lang === 'en' ? 'Settings' : 'Тохиргоо'}
          </h1>
        </div>
        <span className="text-xs text-[#65635e] dark:text-[#8e8c87]">
          {lang === 'en'
            ? 'Display, language, AI alert threshold, and store cameras'
            : 'Дэлгэц, хэл, AI анхааруулгын түвшин болон камерын тохиргоо'}
        </span>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 space-y-5">
          {/* Дэлгэц ба хэлний тохиргоо */}
          <section
            aria-label={lang === 'en' ? 'Display & Language' : 'Дэлгэц ба хэлний тохиргоо'}
            className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-5 space-y-4"
          >
            <div className="pb-2 border-b border-[#e7e4de] dark:border-[#262523]">
              <h2 className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
                {lang === 'en' ? 'Display & Language' : 'Дэлгэц ба хэлний тохиргоо'}
              </h2>
              <p className="text-xs text-[#65635e] dark:text-[#8e8c87] mt-0.5">
                {lang === 'en'
                  ? 'Change display theme and system language.'
                  : 'Дэлгэцийн тохиргоо болон системийн хэлийг өөрчлөх.'}
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87]">
                {lang === 'en' ? 'Display Mode' : 'Дэлгэцийн горим'}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    if (theme !== 'light') onToggleTheme();
                  }}
                  className={`rounded-[14px] border px-3.5 py-2.5 text-center transition-colors cursor-pointer flex items-center justify-center gap-2 ${
                    theme === 'light'
                      ? 'border-[#161616] bg-[#f7f5f0] text-[#161616] dark:border-[#efece6]'
                      : 'border-[#e7e4de] dark:border-[#262523] bg-transparent text-[#65635e] dark:text-[#8e8c87] hover:border-[#8e8c87]'
                  }`}
                >
                  <Sun className="w-4 h-4 shrink-0" />
                  <span className="text-xs font-semibold">
                    {lang === 'en' ? 'Light' : 'Цайвар'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (theme !== 'dark') onToggleTheme();
                  }}
                  className={`rounded-[14px] border px-3.5 py-2.5 text-center transition-colors cursor-pointer flex items-center justify-center gap-2 ${
                    theme === 'dark'
                      ? 'border-[#efece6] bg-[#161616] text-[#efece6]'
                      : 'border-[#e7e4de] dark:border-[#262523] bg-transparent text-[#65635e] dark:text-[#8e8c87] hover:border-[#8e8c87]'
                  }`}
                >
                  <Moon className="w-4 h-4 shrink-0 text-[#ebdb78]" />
                  <span className="text-xs font-semibold">
                    {lang === 'en' ? 'Dark' : 'Харанхуй'}
                  </span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Language' : 'Хэл'}</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setLang('mn')}
                  className={`rounded-[14px] border px-3.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    lang === 'mn'
                      ? 'border-[#161616] dark:border-[#efece6] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]'
                      : 'border-[#e7e4de] dark:border-[#262523] text-[#65635e] dark:text-[#8e8c87] hover:border-[#8e8c87]'
                  }`}
                >
                  Монгол (MN)
                </button>
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`rounded-[14px] border px-3.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    lang === 'en'
                      ? 'border-[#161616] dark:border-[#efece6] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]'
                      : 'border-[#e7e4de] dark:border-[#262523] text-[#65635e] dark:text-[#8e8c87] hover:border-[#8e8c87]'
                  }`}
                >
                  English (EN)
                </button>
              </div>
            </div>
          </section>

          {/* AI анхааруулгын түвшин */}
          <section
            aria-label={lang === 'en' ? 'AI Alert Level' : 'AI анхааруулгын түвшин'}
            className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3 pb-2 border-b border-[#e7e4de] dark:border-[#262523]">
              <div>
                <h2 className="text-sm font-semibold text-[#161616] dark:text-[#efece6] flex items-center gap-1.5">
                  <Sliders className="w-4 h-4" />
                  <span>
                    {lang === 'en' ? 'AI Alert Level' : 'AI анхааруулгын түвшин'}
                  </span>
                </h2>
                <p className="text-xs text-[#65635e] dark:text-[#8e8c87] mt-0.5 leading-relaxed">
                  {lang === 'en'
                    ? 'Set the sensitivity level for alerting on suspicious actions detected by cameras.'
                    : 'Камераар илрүүлсэн сэжигтэй үйлдэлд анхааруулга өгөх мэдрэмжийн түвшинг тохируулна уу.'}
                </p>
              </div>
              <span className="font-mono-tabular text-xs font-semibold text-[#161616] dark:text-[#a5efd9] shrink-0">
                {thresholdPct}%
              </span>
            </div>

            <div className="space-y-3">
              <div className="space-y-2 pt-7">
                <div className="relative flex items-center">
                  {/* Live percentage bubble directly tracking the slider thumb */}
                  <div
                    style={{
                      left: `calc(${thresholdPct}% + ${(0.5 - liveAiThreshold) * 16}px)`,
                    }}
                    className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded-md bg-[#161616] text-[#efece6] dark:bg-[#a5efd9] dark:text-[#040503] px-2 py-0.5 font-mono-tabular text-[11px] font-bold shadow-sm transition-[left] duration-75"
                  >
                    {thresholdPct}%
                  </div>
                  {/* Filled track background */}
                  <div className="pointer-events-none absolute inset-x-0 h-1.5 rounded-full bg-[#e7e4de] dark:bg-[#262523] overflow-hidden">
                    <div
                      style={{ width: `${thresholdPct}%` }}
                      className="h-full rounded-full bg-[#161616] dark:bg-[#a5efd9] transition-[width] duration-75"
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={Math.min(1, Math.max(0, liveAiThreshold))}
                    onChange={(e) => onChangeLiveAiThreshold(Number(e.target.value))}
                    aria-label={lang === 'en' ? 'AI Alert Level' : 'AI анхааруулгын түвшин'}
                    className="relative z-10 w-full appearance-none bg-transparent cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[#161616] dark:[&::-webkit-slider-thumb]:bg-[#a5efd9] [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white dark:[&::-webkit-slider-thumb]:border-[#111110] [&::-webkit-slider-thumb]:shadow-md [&::-webkit-slider-thumb]:transition-transform hover:[&::-webkit-slider-thumb]:scale-110 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-[#161616] dark:[&::-moz-range-thumb]:bg-[#a5efd9] [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white dark:[&::-moz-range-thumb]:border-[#111110]"
                  />
                </div>
                <div className="flex items-center justify-between font-mono-tabular text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87]">
                  <span>0%</span>
                  <span>50%</span>
                  <span>100%</span>
                </div>
              </div>
              <div className="space-y-2 text-[11px] leading-relaxed">
                {THRESHOLD_PRESETS.map((preset) => {
                  const isActive = activePresetValue === preset.value;
                  return (
                    <button
                      key={preset.pct}
                      type="button"
                      onClick={() => onChangeLiveAiThreshold(preset.value)}
                      className={`w-full text-left rounded-[10px] px-2.5 py-1.5 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]'
                          : 'text-[#65635e] dark:text-[#8e8c87] hover:text-[#161616] dark:hover:text-[#efece6]'
                      }`}
                    >
                      <span className="font-semibold text-[#161616] dark:text-[#efece6]">
                        {lang === 'en' ? preset.titleEn : preset.titleMn}
                      </span>{' '}
                      <span className="text-[#5e5c57] dark:text-[#bfbcb7]">
                        {lang === 'en' ? preset.descEn : preset.descMn}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] border border-[#e7e4de] dark:border-[#262523] px-3 py-2 text-[11px] leading-relaxed text-[#5e5c57] dark:text-[#bfbcb7]">
              {lang === 'en' ? (
                <>
                  <strong className="font-semibold text-[#161616] dark:text-[#efece6]">
                    Balanced
                  </strong>{' '}
                  is recommended for everyday store monitoring.
                </>
              ) : (
                <>
                  <strong className="font-semibold text-[#161616] dark:text-[#efece6]">
                    Тэнцвэртэй тохиргоо
                  </strong>{' '}
                  нь дэлгүүрийн өдөр тутмын хяналтад тохиромжтой.
                </>
              )}
            </p>

            <div className="flex items-start gap-2 text-[11px] leading-relaxed text-[#65635e] dark:text-[#8e8c87] pt-0.5">
              <Cpu className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#237a4b] dark:text-[#5fb477]" />
              <span>
                {lang === 'en'
                  ? 'Note: MoveNet + STG-NF (Dec04_1858) analysis runs directly in your browser—no extra server or API setup required.'
                  : 'Тайлбар: MoveNet + STG-NF (Dec04_1858) загварын шинжилгээ хөтөч дээр шууд ажилладаг тул нэмэлт сервер болон API тохируулах шаардлагагүй.'}
              </span>
            </div>
          </section>

          {/* Демо өгөгдөл */}
          {!isSignedIn && (
            <section
              aria-label={lang === 'en' ? 'Demo Data' : 'Демо өгөгдөл'}
              className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
                    {lang === 'en' ? 'Demo Data' : 'Демо өгөгдөл'}
                  </h2>
                  <p className="text-xs text-[#65635e] dark:text-[#8e8c87] mt-0.5">
                    {lang === 'en'
                      ? 'Reset sample cameras and alert records to their initial state.'
                      : 'Туршилтын камер болон анхааруулгын мэдээллийг анхны төлөвт нь буцаах.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onResetDemo}
                  className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] px-3.5 py-2 text-xs font-semibold text-[#161616] dark:text-[#efece6] inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{lang === 'en' ? 'Reset' : 'Сэргээх'}</span>
                </button>
              </div>
              {settingsFeedback && (
                <div
                  className={`rounded-[12px] px-3.5 py-2 text-xs border ${
                    settingsFeedback.ok
                      ? 'bg-[#237a4b]/10 border-[#237a4b]/30 text-[#237a4b] dark:bg-[#5fb477]/10 dark:border-[#5fb477]/35 dark:text-[#5fb477]'
                      : 'bg-[#ba3d2c]/10 border-[#ba3d2c]/30 text-[#ba3d2c] dark:bg-[#ed5145]/10 dark:border-[#ed5145]/35 dark:text-[#ed5145]'
                  }`}
                >
                  {settingsFeedback.msg}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Камерын тохиргоо */}
        <section
          aria-label={lang === 'en' ? 'Camera Settings' : 'Камерын тохиргоо'}
          className="lg:col-span-7 rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#e7e4de] dark:border-[#262523]">
            <div>
              <h2 className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
                {lang === 'en' ? 'Camera Settings' : 'Камерын тохиргоо'}
              </h2>
              <p className="text-xs text-[#65635e] dark:text-[#8e8c87] mt-0.5">
                {lang === 'en'
                  ? 'Register new surveillance cameras, update locations, and manage connection status.'
                  : 'Хяналтын камер шинээр бүртгэх, байршлыг өөрчлөх болон холболтын төлөвийг удирдах.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isSignedIn && onOpenPhoneDialog && (
                <button
                  type="button"
                  onClick={onOpenPhoneDialog}
                  className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] text-[#161616] dark:text-[#efece6] px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>{lang === 'en' ? 'Pair Phone' : 'Утасны камер'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenRegister}
                className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Add Camera' : 'Камер бүртгэх'}</span>
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {cameras.length === 0 ? (
              <div className="rounded-[16px] border border-dashed border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] px-4 py-8 text-center text-xs text-[#65635e] dark:text-[#8e8c87] space-y-2">
                <div>
                  {lang === 'en'
                    ? 'No cameras registered yet. Click "Add Camera" to connect an RTSP or computer camera.'
                    : 'Одоогоор бүртгэсэн камер алга. «Камер бүртгэх» товчоор камер нэмнэ үү.'}
                </div>
              </div>
            ) : (
              cameras.map((cam) => {
                const isUsb = cam.sourceType === 'usb';
                const isUsbActive = cam.camera_id === activeWebcamCameraId;
                const canDelete =
                  (cam.isRegistered && cam.docId) ||
                  !INITIAL_CAMERAS.some((base) => base.camera_id === cam.camera_id);
                const sourceText =
                  cam.sourceType === 'usb'
                    ? lang === 'en'
                      ? 'Computer Camera (USB)'
                      : 'Компьютерийн камер (USB)'
                    : cam.sourceType === 'webrtc'
                      ? lang === 'en'
                        ? 'Phone (WebRTC)'
                        : 'Утасны камер'
                      : 'IP / RTSP';

                return (
                  <div
                    key={cam.docId || cam.camera_id}
                    className="rounded-[16px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0]/70 dark:bg-[#161616]/80 p-3.5 space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                          {cam.camera_id}
                        </span>
                        <span className="text-[11px] text-[#65635e] dark:text-[#8e8c87]">
                          · {sourceText}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {isUsb && cam.status === 'Онлайн' && (
                          isUsbActive && onStopUsbCamera ? (
                            <button
                              type="button"
                              onClick={onStopUsbCamera}
                              className="inline-flex items-center gap-1 rounded-full border border-[#ba3d2c]/40 bg-[#ba3d2c]/10 dark:border-[#ed5145]/40 dark:bg-[#ed5145]/15 px-2.5 py-1 text-[11px] font-semibold text-[#ba3d2c] dark:text-[#ed5145] cursor-pointer"
                            >
                              <VideoOff className="w-3 h-3" />
                              <span>{lang === 'en' ? 'Stop' : 'Зогсоох'}</span>
                            </button>
                          ) : onStartUsbCamera ? (
                            <button
                              type="button"
                              onClick={() => onStartUsbCamera(cam.camera_id)}
                              className="inline-flex items-center gap-1 rounded-full border border-[#237a4b]/40 bg-[#237a4b]/10 dark:border-[#5fb477]/40 dark:bg-[#5fb477]/15 px-2.5 py-1 text-[11px] font-semibold text-[#237a4b] dark:text-[#5fb477] cursor-pointer"
                            >
                              <Camera className="w-3 h-3" />
                              <span>{lang === 'en' ? 'Start' : 'Асаах'}</span>
                            </button>
                          ) : null
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() =>
                              cam.isRegistered && cam.docId
                                ? onRequestDeleteCamera(
                                    'registered',
                                    cam.camera_id,
                                    cam.docId,
                                    cam.name
                                  )
                                : onRequestDeleteCamera('demo', cam.camera_id, undefined, cam.name)
                            }
                            aria-label={
                              lang === 'en'
                                ? `Delete ${cam.camera_id}`
                                : `${cam.camera_id} устгах`
                            }
                            className="p-1.5 rounded-full text-[#65635e] hover:text-[#ba3d2c] dark:text-[#8e8c87] dark:hover:text-[#ed5145] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <div className="sm:col-span-8">
                        <label className="block text-[10px] text-[#65635e] dark:text-[#8e8c87] mb-1">
                          {lang === 'en' ? 'Location / Monitoring Zone' : 'Байршил / Хяналтын бүс'}
                        </label>
                        <input
                          type="text"
                          value={trText(cam.location, lang)}
                          onChange={(e) => onUpdateCameraLocation(cam, e.target.value)}
                          className="w-full px-3 py-1.5 border border-[#d7d3ca] dark:border-[#302f2f] rounded-[10px] bg-[#ffffff] dark:bg-[#111110] text-[#161616] dark:text-[#efece6]"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <label className="block text-[10px] text-[#65635e] dark:text-[#8e8c87] mb-1">
                          {lang === 'en' ? 'Connection Status' : 'Холболтын төлөв'}
                        </label>
                        <select
                          value={cam.status}
                          onChange={(e) =>
                            onUpdateCameraStatus(cam, e.target.value as 'Онлайн' | 'Офлайн')
                          }
                          className="w-full px-2.5 py-1.5 border border-[#d7d3ca] dark:border-[#302f2f] rounded-[10px] bg-[#ffffff] dark:bg-[#111110] text-[#161616] dark:text-[#efece6]"
                        >
                          <option value="Онлайн">
                            {lang === 'en' ? 'Connected' : 'Холбогдсон'}
                          </option>
                          <option value="Офлайн">
                            {lang === 'en' ? 'Disconnected' : 'Холболт тасарсан'}
                          </option>
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
