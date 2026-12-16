import React from 'react';
import { LogIn, Play, Plus, Smartphone, Upload, Video } from 'lucide-react';
import type { User } from 'firebase/auth';
import { AlertItem, CameraItem, RiskLevel, VideoClipItem } from '../data/mockData';
import {
  trCameraStatus,
  trDisclaimer,
  trRisk,
  trText,
  useLang,
} from '../lib/i18n';
import { RiskBadge, StatusBadge } from './Badges';
import { CameraCard } from './CameraCard';

interface MonitoringViewProps {
  user: User | null;
  cameras: CameraItem[];
  registeredCount: number;
  selectedCamera: CameraItem | null;
  orderedAlerts: AlertItem[];
  sortedByDateDesc: AlertItem[];
  videoClips: Record<string, VideoClipItem>;
  pendingCamIds: Set<string>;
  pendingCount: number;
  nowDisplay: string;
  phoneLiveConnected?: boolean;
  phoneLiveStream: MediaStream | null;
  phoneLiveFrameUrl: string | null;
  liveAiEnabled?: boolean;
  liveAiScore?: number;
  liveAiRisk?: RiskLevel;
  liveAiThreshold?: number;
  onToggleLiveAi?: () => void;
  onChangeLiveAiThreshold?: (val: number) => void;
  onSelectCamera: (cameraId: string) => void;
  onSimulateDetection: (cameraId: string) => void;
  onOpenCameraLarge: (cameraId: string) => void;
  onOpenIncident: (alertId: string, cameraId?: string) => void;
  onOpenPhoneDialog: () => void;
  onOpenRegisterDialog: () => void;
  onOpenUploadDialog: () => void;
  onOpenAuth: () => void;
  onDeleteRegistered: (docId: string, cameraId: string, name: string) => void;
}

export const MonitoringView: React.FC<MonitoringViewProps> = ({
  user,
  cameras,
  registeredCount,
  selectedCamera,
  orderedAlerts,
  sortedByDateDesc,
  videoClips,
  pendingCamIds,
  pendingCount,
  nowDisplay,
  phoneLiveConnected = false,
  phoneLiveStream,
  phoneLiveFrameUrl,
  liveAiEnabled = true,
  liveAiScore = 0.12,
  liveAiRisk = 'Бага',
  liveAiThreshold = 0.72,
  onToggleLiveAi,
  onChangeLiveAiThreshold,
  onSelectCamera,
  onSimulateDetection,
  onOpenCameraLarge,
  onOpenIncident,
  onOpenPhoneDialog,
  onOpenRegisterDialog,
  onOpenUploadDialog,
  onOpenAuth,
  onDeleteRegistered,
}) => {
  const { lang } = useLang();

  return (
    <div className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12 py-8 space-y-6">
      <div className="flex flex-wrap justify-between items-end gap-3 border-b border-[#d7d3ca] dark:border-[#262523] pb-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en' ? 'Loss Prevention' : 'Хяналтын самбар'}
          </div>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-medium tracking-[-0.04em] text-[#161616] dark:text-[#efece6]">
            {lang === 'en' ? 'Live Monitoring' : 'Камерын хяналт'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#65635e] dark:text-[#8e8c87]">
          <span className="font-mono-tabular mr-1">{nowDisplay.slice(0, 16)}</span>
          {user && (
            <>
              <button
                type="button"
                onClick={onOpenPhoneDialog}
                className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#161616] hover:border-[#8e8c87] text-[#161616] dark:text-[#efece6] px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Pair Phone Camera' : 'Утасны камер холбох'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenRegisterDialog}
                className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Add Camera' : 'Камер бүртгэх'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Бүртгэлтэй камерын тоо ба PoseLift бичлэг шалгах товч */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="rounded-[16px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] px-4 py-2.5 flex-1 min-w-[220px] flex flex-wrap items-center justify-between gap-3 text-xs">
          {user ? (
            <div className="text-[#5e5c57] dark:text-[#bfbcb7]">
              {lang === 'en' ? 'Active cameras: ' : 'Бүртгэлтэй камер: '}
              <strong className="font-mono-tabular text-[#161616] dark:text-[#efece6]">
                {registeredCount}
              </strong>
            </div>
          ) : lang === 'en' ? (
            <div className="text-[#5e5c57] dark:text-[#bfbcb7]">
              You're currently exploring{' '}
              <strong className="text-[#161616] dark:text-[#efece6]">Demo Mode</strong>.
            </div>
          ) : (
            <div className="text-[#5e5c57] dark:text-[#bfbcb7]">
              Та одоогоор <strong className="text-[#161616] dark:text-[#efece6]">Демо горимоор</strong> туршиж
              байна.
            </div>
          )}
          {!user && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] px-3.5 py-1.5 text-xs font-semibold text-[#161616] dark:text-[#efece6] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'Sign In / Sign Up' : 'Нэвтрэх / Бүртгүүлэх'}</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenUploadDialog}
          className="rounded-full border border-[#161616]/20 dark:border-[#a5efd9]/35 bg-[#ffffff] dark:bg-[#161616] hover:border-[#161616] dark:hover:border-[#a5efd9] text-[#161616] dark:text-[#a5efd9] px-4 py-2.5 text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>
            {lang === 'en'
              ? 'Analyze Video'
              : 'Бичлэг байршуулж PoseLift ML шалгах'}
          </span>
        </button>
      </div>

      <div className="flex flex-col lg:flex-row gap-5 items-start">
        <div className="w-full lg:flex-1 min-w-0 space-y-4">
          {!selectedCamera ? (
            <div className="rounded-[24px] border border-dashed border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-8 sm:p-10 text-center space-y-4">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]">
                <Video className="w-5 h-5" />
              </div>
              <div className="space-y-1.5 max-w-[44ch] mx-auto">
                <h2 className="text-lg font-medium tracking-[-0.02em] text-[#161616] dark:text-[#efece6]">
                  {lang === 'en'
                    ? 'No cameras connected yet'
                    : 'Та одоогоор камер бүртгээгүй байна'}
                </h2>
                <p className="text-xs text-[#65635e] dark:text-[#8e8c87] leading-relaxed">
                  {lang === 'en'
                    ? user
                      ? 'Connect an IP/RTSP camera, pair a smartphone via QR code, or upload store footage to run AI shoplifting detection.'
                      : 'Upload store footage to run AI shoplifting detection, or sign in to connect your cameras.'
                    : user
                      ? 'Шууд хяналт эхлүүлэхийн тулд IP/RTSP камераа бүртгэх, утасны камераа QR кодоор холбох эсвэл бэлэн бичлэг байршуулж ML загвараар шалгана уу.'
                      : 'Шууд хяналт эхлүүлэхийн тулд бэлэн бичлэг байршуулж ML загвараар шалгах эсвэл нэвтэрч камераа бүртгэнэ үү.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {user && (
                  <>
                    <button
                      type="button"
                      onClick={onOpenRegisterDialog}
                      className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{lang === 'en' ? 'Add Camera' : 'Камер бүртгэх'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenPhoneDialog}
                      className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] text-[#161616] dark:text-[#efece6] px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>{lang === 'en' ? 'Pair Phone Camera' : 'Утасны камер холбох'}</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={onOpenUploadDialog}
                  className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] text-[#161616] dark:text-[#efece6] px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{lang === 'en' ? 'Analyze Video' : 'Бичлэг байршуулж шалгах'}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-3.5 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
                <div className="flex-1">
                  <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1.5">
                    {lang === 'en' ? 'Active camera' : 'Камер сонгох'}
                  </label>
                  <select
                    value={selectedCamera.camera_id}
                    onChange={(e) => onSelectCamera(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
                  >
                    {cameras.map((c) => (
                      <option key={c.docId || c.camera_id} value={c.camera_id}>
                        {trText(c.name, lang)} ({trCameraStatus(c.status, lang)})
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => onSimulateDetection(selectedCamera.camera_id)}
                  className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 px-4 py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-opacity cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  {lang === 'en' ? 'Simulate Alert' : 'Жишээ илрүүлэлт үүсгэх'}
                </button>
              </div>

              {phoneLiveConnected && (
                <div className="rounded-[18px] border border-[#237a4b]/35 dark:border-[#5fb477]/35 bg-[#ffffff] dark:bg-[#111110] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        liveAiEnabled ? 'bg-[#5fb477] animate-pulse' : 'bg-[#8e8c87]'
                      }`}
                    />
                    <div>
                      <div className="font-semibold text-[#161616] dark:text-[#efece6]">
                        {lang === 'en'
                          ? `Live AI detection on paired phone is ${
                              liveAiEnabled ? 'active' : 'paused'
                            }`
                          : `Утасны камер дээрх бодит цагийн AI илрүүлэлт ${
                              liveAiEnabled ? 'идэвхтэй' : 'зогссон'
                            }`}
                      </div>
                      <div className="text-[11px] text-[#65635e] dark:text-[#8e8c87] font-mono-tabular">
                        {lang === 'en'
                          ? `Live score: ${Math.round(liveAiScore * 100)}% (${trRisk(liveAiRisk, lang, false)}) · Threshold: ${Math.round(liveAiThreshold * 100)}%`
                          : `Одоогийн хөдөлгөөний оноо: ${Math.round(liveAiScore * 100)}% (${liveAiRisk}) · Босго: ${Math.round(liveAiThreshold * 100)}%`}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {onChangeLiveAiThreshold && (
                      <select
                        value={liveAiThreshold}
                        onChange={(e) => onChangeLiveAiThreshold(Number(e.target.value))}
                        aria-label={lang === 'en' ? 'Alert sensitivity' : 'Илрүүлэлтийн мэдрэг байдал'}
                        className="px-2.5 py-1.5 text-[11px] border border-[#d7d3ca] dark:border-[#302f2f] rounded-full bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
                      >
                        <option value={0.58}>{lang === 'en' ? 'High (58%)' : 'Мэдрэг (58%)'}</option>
                        <option value={0.72}>{lang === 'en' ? 'Balanced (72%)' : 'Стандарт (72%)'}</option>
                        <option value={0.82}>{lang === 'en' ? 'Strict (82%)' : 'Зөвхөн огцом (82%)'}</option>
                      </select>
                    )}
                    {onToggleLiveAi && (
                      <button
                        type="button"
                        onClick={onToggleLiveAi}
                        className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] px-3 py-1.5 text-[11px] font-semibold text-[#161616] dark:text-[#efece6] cursor-pointer"
                      >
                        {lang === 'en'
                          ? liveAiEnabled
                            ? 'Pause AI'
                            : 'Resume AI'
                          : liveAiEnabled
                            ? 'AI түр зогсоох'
                            : 'AI асаах'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                <div className="xl:col-span-7">
                  <CameraCard
                    camera={selectedCamera}
                    isSelected
                    large
                    hasActiveAlert={pendingCamIds.has(selectedCamera.camera_id)}
                    nowDisplay={nowDisplay}
                    liveStream={selectedCamera.camera_id === 'CAM-MOBILE' ? phoneLiveStream : null}
                    liveFrameUrl={
                      selectedCamera.camera_id === 'CAM-MOBILE' ? phoneLiveFrameUrl : null
                    }
                    onDeleteRegistered={(docId, camId) =>
                      onDeleteRegistered(docId, camId, selectedCamera.name)
                    }
                  />
                </div>
                <div className="xl:col-span-5 rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 space-y-3">
                  <div className="border-b border-[#e7e4de] dark:border-[#262523] pb-2.5">
                    <div className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
                      {selectedCamera.camera_id} ·{' '}
                      {lang === 'en' ? 'Activity Feed' : 'Илрүүлэлтийн түүх'}
                    </div>
                    <div className="text-xs text-[#65635e] dark:text-[#8e8c87] mt-0.5">
                      {lang === 'en' ? 'Zone: ' : 'Байршил: '}
                      {trText(selectedCamera.location, lang)} ·{' '}
                      {lang === 'en' ? 'Last frame: ' : 'Сүүлийн кадр: '}
                      <span className="font-mono-tabular">
                        {trText(selectedCamera.last_frame_time, lang)}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                    {selectedCamera.timeline.map((t, idx) => (
                      <div
                        key={idx}
                        className="rounded-[12px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] p-2.5 text-xs"
                      >
                        <div className="flex justify-between items-center mb-1">
                          <span className="font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                            {t.time}
                          </span>
                          <RiskBadge risk={t.risk} />
                        </div>
                        <div className="text-[#5e5c57] dark:text-[#bfbcb7]">
                          {trText(t.event, lang)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {cameras.map((cam) => (
                  <CameraCard
                    key={cam.docId || cam.camera_id}
                    camera={cam}
                    isSelected={cam.camera_id === selectedCamera.camera_id}
                    hasActiveAlert={pendingCamIds.has(cam.camera_id)}
                    nowDisplay={nowDisplay}
                    liveStream={cam.camera_id === 'CAM-MOBILE' ? phoneLiveStream : null}
                    liveFrameUrl={cam.camera_id === 'CAM-MOBILE' ? phoneLiveFrameUrl : null}
                    onOpenLarge={onOpenCameraLarge}
                    onDeleteRegistered={(docId, camId) =>
                      onDeleteRegistered(docId, camId, cam.name)
                    }
                  />
                ))}
              </div>
            </>
          )}
        </div>

        {/* Баруун талын анхааруулгын жагсаалт */}
        <div className="w-full lg:w-[350px] shrink-0 space-y-3">
          <div className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
                {lang === 'en' ? 'Alerts' : 'Анхааруулга'}
              </span>
              <span className="font-mono-tabular text-xs font-semibold text-[#9c6b16] dark:text-[#ebdb78]">
                {lang === 'en' ? `Pending: ${pendingCount}` : `Шалгах: ${pendingCount}`}
              </span>
            </div>
            <div className="text-xs text-[#65635e] dark:text-[#8e8c87] mt-0.5">
              {lang === 'en'
                ? 'Unreviewed flags appear at the top'
                : 'Шинэ болон шалгагдаагүй тохиолдлууд эхэнд харагдана'}
            </div>
          </div>

          <div className="max-h-[580px] overflow-y-auto space-y-2.5 pr-0.5">
            {orderedAlerts.length === 0 ? (
              <div className="rounded-[20px] border border-dashed border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-5 text-center text-xs text-[#65635e] dark:text-[#8e8c87] space-y-2">
                <div>
                  {lang === 'en' ? 'No incidents flagged yet.' : 'Одоогоор үүссэн анхааруулга алга байна.'}
                </div>
                <button
                  type="button"
                  onClick={onOpenUploadDialog}
                  className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] px-3.5 py-1.5 text-[11px] font-semibold text-[#161616] dark:text-[#efece6] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3 h-3" />
                  <span>{lang === 'en' ? 'Analyze Video' : 'Бичлэг шалгах'}</span>
                </button>
              </div>
            ) : (
              orderedAlerts.map((alert) => {
                const camName = trText(
                  alert.camera_name ||
                    cameras.find((c) => c.camera_id === alert.camera_id)?.name ||
                    `${alert.camera_id} — ${alert.camera_location}`,
                  lang
                );
                const isPending = alert.review_status === 'Шалгах шаардлагатай';
                return (
                  <div
                    key={alert.alert_id}
                    className={`rounded-[20px] border p-3.5 space-y-2 transition-colors ${
                      isPending
                        ? 'border-[#f5c2c0] bg-[#fef3f2] dark:border-[#5e2926] dark:bg-[#231211]'
                        : 'border-[#d7d3ca] bg-[#ffffff] dark:border-[#302f2f] dark:bg-[#111110]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular text-xs font-semibold text-[#161616] dark:text-[#efece6]">
                        {alert.alert_id}
                        {alert.is_new && isPending && (
                          <span className="ml-2 text-[#ba3d2c] dark:text-[#ed5145] font-sans">
                            · {lang === 'en' ? 'New' : 'Шинэ'}
                          </span>
                        )}
                      </span>
                      <RiskBadge risk={alert.risk_level} />
                    </div>

                    <div className="text-xs text-[#5e5c57] dark:text-[#bfbcb7] space-y-1 leading-snug">
                      <div>
                        <span className="text-[#65635e] dark:text-[#8e8c87]">
                          {lang === 'en' ? 'Camera:' : 'Камер:'}
                        </span>{' '}
                        {camName}
                      </div>
                      <div className="font-mono-tabular text-[11px] text-[#65635e] dark:text-[#8e8c87]">
                        {alert.timestamp} · {lang === 'en' ? 'Confidence:' : 'AI:'}{' '}
                        <strong className="text-[#161616] dark:text-[#efece6]">
                          {Math.round(alert.ml_score * 100)}%
                        </strong>
                      </div>
                      <div className="pt-0.5 text-[#161616] dark:text-[#efece6]">
                        {trText(alert.movement_summary, lang)}
                      </div>
                      <div className="pt-1">
                        <StatusBadge status={alert.review_status} />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenIncident(alert.alert_id, alert.camera_id)}
                      className={`w-full py-2 px-3 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                        isPending
                          ? 'bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90'
                          : 'border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6] hover:border-[#8e8c87]'
                      }`}
                    >
                      {lang === 'en' ? 'Review Clip' : 'Бичлэг үзэж шалгах'}
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="rounded-[16px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#111110] px-3.5 py-2.5 text-[11px] text-[#65635e] dark:text-[#8e8c87] leading-snug">
            {trDisclaimer(lang)}
          </div>
        </div>
      </div>

      {sortedByDateDesc.length > 1 && (
        <div className="pt-6 border-t border-[#d7d3ca] dark:border-[#262523]">
          <div className="flex flex-wrap justify-between items-baseline gap-2 mb-3">
            <span className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
              {lang === 'en' ? 'Recent Incidents' : 'Өмнөх сэжигтэй үйл явдлууд'}
            </span>
            <span className="text-xs text-[#65635e] dark:text-[#8e8c87]">
              {lang === 'en'
                ? 'Latest flagged & reviewed events'
                : 'Сүүлийн шалгагдсан болон бүртгэгдсэн тохиолдлууд'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {sortedByDateDesc.slice(1, 4).map((hist) => {
              const clip = videoClips[hist.video_clip_id];
              const clipBadge =
                clip?.live_frames?.length
                  ? lang === 'en'
                    ? 'Phone Feed'
                    : 'Утасны бичлэг'
                  : clip?.source_type === 'cctv_clip'
                    ? lang === 'en'
                      ? 'CCTV Clip'
                      : 'CCTV бичлэг'
                    : clip?.source_type === 'demo_clip'
                      ? lang === 'en'
                        ? 'Sample Clip'
                        : 'Demo бичлэг'
                      : lang === 'en'
                        ? 'No Clip'
                        : 'Бичлэггүй';
              const camName = trText(
                hist.camera_name ||
                  cameras.find((c) => c.camera_id === hist.camera_id)?.name ||
                  `${hist.camera_id} — ${hist.camera_location}`,
                lang
              );
              return (
                <div
                  key={hist.alert_id}
                  className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-[#65635e] dark:text-[#8e8c87] mb-2">
                      <span>{clipBadge}</span>
                      <span className="font-mono-tabular text-[#161616] dark:text-[#efece6] font-semibold">
                        {lang === 'en' ? 'Confidence' : 'AI'} {Math.round(hist.ml_score * 100)}%
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
                      {camName}
                    </div>
                    <div className="font-mono-tabular text-xs text-[#65635e] dark:text-[#8e8c87] mt-1">
                      {hist.alert_id} · {hist.timestamp}
                    </div>
                    <div className="mt-2">
                      <StatusBadge status={hist.review_status} />
                    </div>
                    {hist.employee_notes && (
                      <div className="mt-2.5 text-xs text-[#5e5c57] dark:text-[#bfbcb7] bg-[#f7f5f0] dark:bg-[#161616] border border-[#e7e4de] dark:border-[#262523] rounded-[10px] px-3 py-2 line-clamp-2">
                        {trText(hist.employee_notes, lang)}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenIncident(hist.alert_id, hist.camera_id)}
                    className="w-full mt-3 py-2 px-3 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-colors cursor-pointer"
                  >
                    {lang === 'en' ? 'View Clip' : 'Бичлэг үзэх'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
