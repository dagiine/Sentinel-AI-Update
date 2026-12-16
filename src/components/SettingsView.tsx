import React from 'react';
import { Moon, Plus, Smartphone, Sun, Trash2 } from 'lucide-react';
import { CameraItem, INITIAL_CAMERAS } from '../data/mockData';
import { trCameraStatus, trText, useLang } from '../lib/i18n';

interface SettingsViewProps {
  theme: 'dark' | 'light';
  isSignedIn?: boolean;
  dataMode: 'mock' | 'api';
  apiBaseUrl: string;
  cameras: CameraItem[];
  settingsFeedback: { ok: boolean; msg: string } | null;
  onToggleTheme: () => void;
  onSelectMockMode: () => void;
  onSelectApiMode: () => void;
  onApiBaseUrlChange: (url: string) => void;
  onCheckHealth: (url: string) => void;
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

export const SettingsView: React.FC<SettingsViewProps> = ({
  theme,
  isSignedIn = false,
  dataMode,
  apiBaseUrl,
  cameras,
  settingsFeedback,
  onToggleTheme,
  onSelectMockMode,
  onSelectApiMode,
  onApiBaseUrlChange,
  onCheckHealth,
  onResetDemo,
  onOpenRegister,
  onOpenPhoneDialog,
  onUpdateCameraLocation,
  onUpdateCameraStatus,
  onRequestDeleteCamera,
}) => {
  const { lang, toggleLang } = useLang();

  return (
    <div className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12 py-8 space-y-5">
      <div className="flex flex-wrap justify-between items-end gap-2 pb-4 border-b border-[#d7d3ca] dark:border-[#262523]">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en' ? 'Preferences' : 'Системийн тохиргоо'}
          </div>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-medium tracking-[-0.04em] text-[#161616] dark:text-[#efece6]">
            {lang === 'en' ? 'Settings' : 'Тохиргоо'}
          </h1>
        </div>
        <span className="text-xs text-[#65635e] dark:text-[#8e8c87]">
          {lang === 'en'
            ? 'Theme, language, backend connection, and store cameras'
            : 'Харагдах горим, API тохиргоо болон камерын удирдлага'}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#e7e4de] dark:border-[#262523]">
            <span className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
              {lang === 'en' ? 'Mode & Backend' : 'Горим болон API тохиргоо'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleLang}
                className="inline-flex items-center gap-1 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] px-3 py-1 text-[11px] font-bold text-[#161616] dark:text-[#efece6] cursor-pointer"
              >
                <span>{lang === 'mn' ? 'EN / MN' : 'MN / EN'}</span>
              </button>
              <button
                type="button"
                onClick={onToggleTheme}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] px-3 py-1 text-[11px] font-semibold text-[#161616] dark:text-[#efece6] cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-3 h-3" /> : <Moon className="w-3 h-3" />}
                <span>
                  {lang === 'en'
                    ? theme === 'dark'
                      ? 'Light Mode'
                      : 'Dark Mode'
                    : theme === 'dark'
                      ? 'Цайвар горим'
                      : 'Харанхуй горим'}
                </span>
              </button>
            </div>
          </div>

          <div className="space-y-2 text-xs text-[#5e5c57] dark:text-[#bfbcb7]">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="radio"
                checked={dataMode === 'mock'}
                onChange={onSelectMockMode}
                className="accent-[#161616] dark:accent-[#efece6]"
              />
              <span>
                {lang === 'en' ? 'Demo Mode (Sample Footage)' : 'Демо горим (Жишээ өгөгдөл)'}
              </span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="radio"
                checked={dataMode === 'api'}
                onChange={onSelectApiMode}
                className="accent-[#161616] dark:accent-[#efece6]"
              />
              <span>
                {lang === 'en' ? 'Live Backend Mode (API)' : 'FastAPI Backend горим (API)'}
              </span>
            </label>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
              {lang === 'en' ? 'Backend URL (API_BASE_URL)' : 'API хаяг (API_BASE_URL)'}
            </label>
            <input
              type="text"
              value={apiBaseUrl}
              onChange={(e) => onApiBaseUrlChange(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6] font-mono-tabular"
            />
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onCheckHealth(apiBaseUrl)}
              className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 px-4 py-2 text-xs font-semibold transition-opacity cursor-pointer"
            >
              {lang === 'en' ? 'Test Connection' : 'Холболт шалгах'}
            </button>
            <button
              type="button"
              onClick={onResetDemo}
              className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] px-4 py-2 text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-colors cursor-pointer"
            >
              {lang === 'en' ? 'Reset Demo Data' : 'Демо өгөгдөл сэргээх'}
            </button>
          </div>
          {settingsFeedback && (
            <div
              className={`rounded-[12px] px-3.5 py-2.5 text-xs border ${
                settingsFeedback.ok
                  ? 'bg-[#237a4b]/10 border-[#237a4b]/30 text-[#237a4b] dark:bg-[#5fb477]/10 dark:border-[#5fb477]/35 dark:text-[#5fb477]'
                  : 'bg-[#ba3d2c]/10 border-[#ba3d2c]/30 text-[#ba3d2c] dark:bg-[#ed5145]/10 dark:border-[#ed5145]/35 dark:text-[#ed5145]'
              }`}
            >
              {settingsFeedback.msg}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#e7e4de] dark:border-[#262523]">
            <span className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
              {lang === 'en' ? 'Connected Cameras' : 'Камерын тохиргоо'}
            </span>
            <div className="flex items-center gap-2">
              {isSignedIn && onOpenPhoneDialog && (
                <button
                  type="button"
                  onClick={onOpenPhoneDialog}
                  className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] text-[#161616] dark:text-[#efece6] px-3 py-1 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Smartphone className="w-3 h-3" />
                  <span>{lang === 'en' ? 'Pair Phone Camera' : 'Утасны камер холбох'}</span>
                </button>
              )}
              {isSignedIn && (
                <button
                  type="button"
                  onClick={onOpenRegister}
                  className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] px-3 py-1 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>{lang === 'en' ? 'Add' : 'Нэмэх'}</span>
                </button>
              )}
            </div>
          </div>
          <div className="space-y-3">
            {cameras.length === 0 ? (
              <div className="rounded-[14px] border border-dashed border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] px-4 py-6 text-center text-xs text-[#65635e] dark:text-[#8e8c87]">
                {isSignedIn
                  ? lang === 'en'
                    ? 'No cameras connected yet. Click "Add" to connect one.'
                    : 'Одоогоор бүртгэсэн камер алга. «Нэмэх» товчоор камер бүртгэнэ үү.'
                  : lang === 'en'
                    ? 'Sign in to manage store cameras.'
                    : 'Камер бүртгэхийн тулд эхлээд нэвтэрнэ үү.'}
              </div>
            ) : (
              cameras.map((cam) => (
                <div
                  key={cam.docId || cam.camera_id}
                  className="grid grid-cols-12 gap-2 items-center text-xs"
                >
                  <span className="col-span-3 font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6] truncate">
                    {cam.camera_id}
                  </span>
                  <input
                    type="text"
                    value={trText(cam.location, lang)}
                    onChange={(e) => onUpdateCameraLocation(cam, e.target.value)}
                    className="col-span-5 px-2.5 py-1.5 border border-[#d7d3ca] dark:border-[#302f2f] rounded-[10px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
                  />
                  <select
                    value={cam.status}
                    onChange={(e) =>
                      onUpdateCameraStatus(cam, e.target.value as 'Онлайн' | 'Офлайн')
                    }
                    className="col-span-3 px-2 py-1.5 border border-[#d7d3ca] dark:border-[#302f2f] rounded-[10px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
                  >
                    <option value="Онлайн">{trCameraStatus('Онлайн', lang)}</option>
                    <option value="Офлайн">{trCameraStatus('Офлайн', lang)}</option>
                  </select>
                  <div className="col-span-1 flex justify-end">
                    {cam.isRegistered && cam.docId ? (
                      <button
                        type="button"
                        onClick={() =>
                          onRequestDeleteCamera('registered', cam.camera_id, cam.docId!, cam.name)
                        }
                        aria-label={lang === 'en' ? `Delete ${cam.camera_id}` : `${cam.camera_id} устгах`}
                        className="p-1.5 rounded-full text-[#65635e] hover:text-[#ba3d2c] dark:text-[#8e8c87] dark:hover:text-[#ed5145] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ) : !INITIAL_CAMERAS.some((base) => base.camera_id === cam.camera_id) ? (
                      <button
                        type="button"
                        onClick={() =>
                          onRequestDeleteCamera('demo', cam.camera_id, undefined, cam.name)
                        }
                        aria-label={lang === 'en' ? `Delete ${cam.camera_id}` : `${cam.camera_id} устгах`}
                        className="p-1.5 rounded-full text-[#65635e] hover:text-[#ba3d2c] dark:text-[#8e8c87] dark:hover:text-[#ed5145] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
