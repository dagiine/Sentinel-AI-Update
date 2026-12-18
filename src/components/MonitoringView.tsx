import React from 'react';
import { LogIn, Play, Plus, Smartphone, Upload, Video } from 'lucide-react';
import type { User } from 'firebase/auth';
import { AlertItem, CameraItem, RiskLevel, VideoClipItem } from '../data/mockData';
import { trCameraStatus, trDisclaimer, trText, useLang } from '../lib/i18n';
import type { TrackedPoseFrame } from '../lib/poseEstimatorBrowser';
import { getRiskSurfaceClass, RiskBadge, StatusBadge } from './Badges';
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
  webcamConnected?: boolean;
  webcamStream?: MediaStream | null;
  webcamError?: string | null;
  activeWebcamCameraId?: string | null;
  activeLiveCameraId?: string | null;
  liveAiEnabled?: boolean;
  liveAiScore?: number | null;
  liveAiStatus?: string;
  liveAiRisk?: RiskLevel | null;
  liveAiThreshold?: number;
  livePoses?: TrackedPoseFrame[];
  liveFlaggedIds?: string[];
  livePersonAiMap?: Record<string, number>;
  onStartUsbCamera?: (cameraId: string) => void;
  onStopUsbCamera?: () => void;
  onToggleLiveAi?: () => void;
  onChangeLiveAiThreshold?: (val: number) => void;
  onSelectCamera: (cameraId: string) => void;
  onSimulateDetection: (cameraId: string, presetClipId?: string) => void;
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
  webcamConnected = false,
  webcamStream = null,
  webcamError = null,
  activeWebcamCameraId = null,
  activeLiveCameraId = null,
  liveAiEnabled = true,
  liveAiScore = null,
  liveAiStatus = "",
  liveAiRisk = null,
  liveAiThreshold = 0.55,
  livePoses = [],
  liveFlaggedIds = [],
  livePersonAiMap = {},
  onStartUsbCamera,
  onStopUsbCamera,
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
      <header className="flex flex-wrap justify-between items-end gap-3 border-b border-[#d7d3ca] dark:border-[#262523] pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#65635e] dark:text-[#8e8c87]">
            {lang === 'en' ? 'Loss Prevention' : 'Хяналтын самбар'}
          </p>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-medium tracking-[-0.04em] text-[#161616] dark:text-[#efece6]">
            {lang === 'en' ? 'Live Monitoring' : 'Камерын хяналт'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#65635e] dark:text-[#8e8c87]">
          <time className="font-mono-tabular mr-1">{nowDisplay.slice(0, 16)}</time>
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
      </header>

      {webcamError && (
        <div
          role="alert"
          className="rounded-[16px] border border-[#ba3d2c]/35 dark:border-[#ed5145]/40 bg-[#ba3d2c]/10 dark:bg-[#ed5145]/10 px-4 py-2.5 text-xs text-[#ba3d2c] dark:text-[#ed5145]"
        >
          {webcamError}
        </div>
      )}

      {/* Бүртгэлтэй камерын тоо ба PoseLift бичлэг шалгах товч */}
      <section aria-label={lang === 'en' ? 'Camera Summary & Video Analysis' : 'Камер ба бичлэг шинжилгээ'} className="flex flex-wrap items-center justify-between gap-3">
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
          <span>{lang === 'en' ? 'Analyze Video' : 'Видео шинжлэх'}</span>
        </button>
      </section>

      <div className="flex flex-col lg:flex-row gap-5 items-start">
        <section aria-label={lang === 'en' ? 'Camera Feeds' : 'Камерын харагдац'} className="w-full lg:flex-1 min-w-0 space-y-4">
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
                      ? 'Connect a camera or upload video for STG-NF inference.'
                      : 'Upload video for STG-NF inference or sign in to connect cameras.'
                    : user
                      ? 'Камераа холбоно уу эсвэл видео байршуулж STG-NF-ээр шинжилнэ үү.'
                      : 'STG-NF шинжилгээнд видео байршуулна уу.'}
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
                  <span>{lang === 'en' ? 'Analyze Video' : 'Видео шинжлэх'}</span>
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
                {!user && (
                  <button
                    type="button"
                    onClick={() => onSimulateDetection(selectedCamera.camera_id)}
                    className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 px-4 py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-opacity cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {lang === 'en' ? 'Simulate Incident' : 'Сэжигтэй жишээ үүсгэх'}
                  </button>
                )}
              </div>

              {/* Demo Incident Test Examples (guest / demo mode only) */}
              {!user && (
                <div className="rounded-[18px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="text-xs">
                    <span className="font-semibold text-[#161616] dark:text-[#efece6]">
                      {lang === 'en' ? 'Demo Test Scenarios (Dec04_1858):' : 'Демо туршилтын жишээ (Dec04_1858):'}
                    </span>{' '}
                    <span className="text-[#65635e] dark:text-[#8e8c87]">
                      {lang === 'en'
                        ? 'Trigger a scored PoseLift incident on the selected camera'
                        : 'Сонгосон камер дээр бэлэн жишээгээр анхааруулга үүсгэж шалгах'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      {
                        clipId: '03_0267',
                        mn: 'Тавиурын сэжигтэй үйлдэл',
                        en: 'Shelf Grab · Multi-Person',
                      },
                      {
                        clipId: '04_0213',
                        mn: 'Бараа нуух хөдөлгөөн',
                        en: 'Concealment Motion',
                      },
                      {
                        clipId: '01_0245',
                        mn: 'Огцом эргэж гарах',
                        en: 'Abrupt Turn & Exit',
                      },
                    ].map((ex) => (
                      <button
                        key={ex.clipId}
                        type="button"
                        onClick={() => onSimulateDetection(selectedCamera.camera_id, ex.clipId)}
                        className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#ba3d2c] dark:hover:border-[#ed5145] px-3 py-1.5 text-[11px] font-medium text-[#161616] dark:text-[#efece6] transition-colors cursor-pointer"
                      >
                        + {lang === 'en' ? ex.en : ex.mn}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(phoneLiveConnected || webcamConnected) && (
                <div className="rounded-[18px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] px-4 py-3 text-xs space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={onToggleLiveAi}
                        className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] px-3.5 py-1.5 font-semibold cursor-pointer"
                      >
                        {liveAiEnabled
                          ? lang === 'en'
                            ? 'Pause Live AI'
                            : 'Шууд AI зогсоох'
                          : lang === 'en'
                            ? 'Start Live AI'
                            : 'Шууд AI эхлүүлэх'}
                      </button>
                      <span className="font-mono-tabular text-[#5e5c57] dark:text-[#a5efd9]">
                        {activeLiveCameraId ? `${activeLiveCameraId} · ` : ''}
                        {liveAiStatus}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      {onChangeLiveAiThreshold && (
                        <label className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#65635e] dark:text-[#8e8c87]">
                          <span>
                            {lang === 'en' ? 'Alert' : 'Босго'} {Math.round(liveAiThreshold * 100)}%
                          </span>
                          <input
                            type="range"
                            min={0.35}
                            max={0.85}
                            step={0.02}
                            value={liveAiThreshold}
                            onChange={(e) => onChangeLiveAiThreshold(Number(e.target.value))}
                            className="w-20 accent-[#161616] dark:accent-[#a5efd9] cursor-pointer"
                          />
                        </label>
                      )}
                      {liveAiScore !== null && (
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular font-semibold">
                            AI {Math.round(liveAiScore * 100)}%
                          </span>
                          {liveAiRisk && <RiskBadge risk={liveAiRisk} />}
                        </div>
                      )}
                    </div>
                  </div>
                  <p className="text-[11px] text-[#65635e] dark:text-[#8e8c87] leading-relaxed border-t border-[#e7e4de] dark:border-[#262523] pt-2">
                    <strong className="text-[#161616] dark:text-[#efece6]">
                      {lang === 'en' ? 'Detected shoplifting cues: ' : 'Сэжигтэй гэж таних үйлдэл: '}
                    </strong>
                    {lang === 'en'
                      ? '① Reaching out & tucking items toward chest/pocket · ② Looking left/right or abrupt torso turns · ③ Bending/crouching low · ④ Sudden high-speed hand grab.'
                      : '① Бараа руу сунгаж аваад цээж/халаас руу татаж нуух · ② Ийш тийш харж эргэх · ③ Доош бөхийж нуугдах · ④ Огцом хурдан гарын таталт (Бүтэн эсвэл цээжнээс дээш хэсэг тод харагдах үед).'}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-12 gap-4">
                <div className="xl:col-span-7">
                  <CameraCard
                    camera={selectedCamera}
                    isSelected
                    large
                    hasActiveAlert={pendingCamIds.has(selectedCamera.camera_id)}
                    nowDisplay={nowDisplay}
                    liveStream={
                      selectedCamera.camera_id === activeWebcamCameraId
                        ? webcamStream
                        : selectedCamera.camera_id === 'CAM-MOBILE'
                          ? phoneLiveStream
                          : null
                    }
                    liveFrameUrl={
                      selectedCamera.camera_id === 'CAM-MOBILE' ? phoneLiveFrameUrl : null
                    }
                    livePoses={
                      selectedCamera.camera_id === activeLiveCameraId ? livePoses : []
                    }
                    liveFlaggedIds={
                      selectedCamera.camera_id === activeLiveCameraId ? liveFlaggedIds : []
                    }
                    livePersonAiMap={
                      selectedCamera.camera_id === activeLiveCameraId ? livePersonAiMap : {}
                    }
                    isUsbWebcamActive={selectedCamera.camera_id === activeWebcamCameraId}
                    onStartUsbCamera={onStartUsbCamera}
                    onStopUsbCamera={onStopUsbCamera}
                    onDeleteRegistered={(docId, camId) =>
                      onDeleteRegistered(docId, camId, selectedCamera.name)
                    }
                  />
                </div>
                <div className="xl:col-span-5 rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 space-y-3">
                  <div className="border-b border-[#e7e4de] dark:border-[#262523] pb-2.5">
                    <h2 className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
                      {selectedCamera.camera_id} ·{' '}
                      {lang === 'en' ? 'Activity Feed' : 'Илрүүлэлтийн түүх'}
                    </h2>
                    <div className="text-xs text-[#65635e] dark:text-[#8e8c87] mt-0.5">
                      {lang === 'en' ? 'Zone: ' : 'Байршил: '}
                      {trText(selectedCamera.location, lang)} ·{' '}
                      {lang === 'en' ? 'Last frame: ' : 'Сүүлийн кадр: '}
                      <time className="font-mono-tabular">
                        {trText(selectedCamera.last_frame_time, lang)}
                      </time>
                    </div>
                  </div>
                  <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                    {selectedCamera.timeline.map((t, idx) => (
                      <article
                        key={idx}
                        className="rounded-[12px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] p-2.5 text-xs"
                      >
                        <div className="flex justify-between items-center mb-1">
                          <time className="font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                            {t.time}
                          </time>
                          <RiskBadge risk={t.risk} />
                        </div>
                        <p className="text-[#5e5c57] dark:text-[#bfbcb7]">
                          {trText(t.event, lang)}
                        </p>
                      </article>
                    ))}
                  </div>
                </div>
              </div>

              <div
                className={`grid grid-cols-1 md:grid-cols-2 ${
                  cameras.length > 4 ? 'xl:grid-cols-3' : ''
                } gap-3.5`}
              >
                {cameras.map((cam) => (
                  <CameraCard
                    key={cam.docId || cam.camera_id}
                    camera={cam}
                    isSelected={cam.camera_id === selectedCamera.camera_id}
                    hasActiveAlert={pendingCamIds.has(cam.camera_id)}
                    nowDisplay={nowDisplay}
                    liveStream={
                      cam.camera_id === activeWebcamCameraId
                        ? webcamStream
                        : cam.camera_id === 'CAM-MOBILE'
                          ? phoneLiveStream
                          : null
                    }
                    liveFrameUrl={cam.camera_id === 'CAM-MOBILE' ? phoneLiveFrameUrl : null}
                    livePoses={cam.camera_id === activeLiveCameraId ? livePoses : []}
                    liveFlaggedIds={cam.camera_id === activeLiveCameraId ? liveFlaggedIds : []}
                    livePersonAiMap={cam.camera_id === activeLiveCameraId ? livePersonAiMap : {}}
                    isUsbWebcamActive={cam.camera_id === activeWebcamCameraId}
                    onStartUsbCamera={onStartUsbCamera}
                    onStopUsbCamera={onStopUsbCamera}
                    onOpenLarge={onOpenCameraLarge}
                    onDeleteRegistered={(docId, camId) =>
                      onDeleteRegistered(docId, camId, cam.name)
                    }
                  />
                ))}
              </div>
            </>
          )}
        </section>

        {/* Баруун талын анхааруулгын жагсаалт */}
        <aside aria-label={lang === 'en' ? 'Active Alerts' : 'Анхааруулгын жагсаалт'} className="w-full lg:w-[350px] shrink-0 space-y-3">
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
              <div className="rounded-[20px] border border-dashed border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-5 text-center text-xs text-[#65635e] dark:text-[#8e8c87] space-y-2.5">
                <div>
                  {lang === 'en' ? 'No incidents flagged yet.' : 'Одоогоор үүссэн анхааруулга алга байна.'}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {!user && (
                    <button
                      type="button"
                      onClick={() => onSimulateDetection(selectedCamera?.camera_id || 'CAM-02', '03_0267')}
                      className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] px-3.5 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      <span>{lang === 'en' ? 'Try Demo Alert' : 'Демо жишээ үүсгэх'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenUploadDialog}
                    className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] px-3.5 py-1.5 text-[11px] font-semibold text-[#161616] dark:text-[#efece6] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    <span>{lang === 'en' ? 'Analyze Video' : 'Видео шинжлэх'}</span>
                  </button>
                </div>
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
                  <article
                    key={alert.alert_id}
                    className={`rounded-[20px] border p-3.5 space-y-2 transition-colors ${
                      isPending
                        ? getRiskSurfaceClass(alert.risk_level)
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
                        <time>{alert.timestamp}</time> · {lang === 'en' ? 'Confidence:' : 'AI:'}{' '}
                        <strong className="text-[#161616] dark:text-[#efece6]">
                          {Math.round(alert.ml_score * 100)}%
                        </strong>
                      </div>
                      <p className="pt-1 text-[13px] sm:text-sm font-medium leading-relaxed text-[#161616] dark:text-[#efece6]">
                        {trText(alert.movement_summary, lang)}
                      </p>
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
                  </article>
                );
              })
            )}
          </div>

          <p className="rounded-[16px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#111110] px-3.5 py-2.5 text-[11px] text-[#65635e] dark:text-[#8e8c87] leading-snug">
            {trDisclaimer(lang)}
          </p>
        </aside>
      </div>

      {sortedByDateDesc.length > 1 && (
        <section aria-label={lang === 'en' ? 'Recent Incidents' : 'Өмнөх сэжигтэй үйл явдлууд'} className="pt-6 border-t border-[#d7d3ca] dark:border-[#262523]">
          <div className="flex flex-wrap justify-between items-baseline gap-2 mb-3">
            <h2 className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
              {lang === 'en' ? 'Recent Incidents' : 'Өмнөх сэжигтэй үйл явдлууд'}
            </h2>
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
                  ? clip.camera_id === 'CAM-MOBILE'
                    ? lang === 'en'
                      ? 'Phone Feed'
                      : 'Утасны бичлэг'
                    : lang === 'en'
                      ? 'Live Camera'
                      : 'Шууд бичлэг'
                  : clip?.source_type === 'cctv_clip'
                    ? lang === 'en'
                      ? 'CCTV Clip'
                      : 'CCTV бичлэг'
                    : clip?.source_type === 'demo_clip'
                      ? lang === 'en'
                        ? 'Sample Clip'
                        : 'Demo бичлэг'
                      : hist.has_saved_clip
                        ? lang === 'en'
                          ? 'Saved Clip'
                          : 'Хадгалсан бичлэг'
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
                <article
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
                    <h3 className="text-sm font-semibold text-[#161616] dark:text-[#efece6]">
                      {camName}
                    </h3>
                    <div className="font-mono-tabular text-xs text-[#65635e] dark:text-[#8e8c87] mt-1">
                      {hist.alert_id} · <time>{hist.timestamp}</time>
                    </div>
                    <div className="mt-2">
                      <StatusBadge status={hist.review_status} />
                    </div>
                    {hist.employee_notes && (
                      <p className="mt-2.5 text-xs text-[#5e5c57] dark:text-[#bfbcb7] bg-[#f7f5f0] dark:bg-[#161616] border border-[#e7e4de] dark:border-[#262523] rounded-[10px] px-3 py-2 line-clamp-2">
                        {trText(hist.employee_notes, lang)}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenIncident(hist.alert_id, hist.camera_id)}
                    className="w-full mt-3 py-2 px-3 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#f7f5f0] dark:bg-[#161616] hover:border-[#8e8c87] text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-colors cursor-pointer"
                  >
                    {lang === 'en' ? 'View Clip' : 'Бичлэг үзэх'}
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
