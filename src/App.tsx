import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  Bell,
  CheckCircle2,
  Home,
  LogIn,
  LogOut,
  Moon,
  Settings,
  Sun,
  User as UserIcon,
  Video,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useScroll } from 'motion/react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  AlertItem,
  CameraItem,
  INITIAL_CAMERAS,
  PageKey,
  ReviewStatus,
  TimelineEvent,
  VideoClipItem,
  createDemoReportAlerts,
  formatNowTimestamp,
} from './data/mockData';
import {
  ALERT_POSELIFT_SEQUENCE_IDS,
  POSELIFT_TEST_CLIPS,
} from './data/poseliftTestClips';
import { scorePoseLiftClipWithModel } from './lib/stgNF';
import { AiIncidentReport, generateAiIncidentReport } from './lib/aiReport';
import { LanguageProvider, trDisclaimer, useLang } from './lib/i18n';
import {
  auth,
  AuthActionResult,
  deleteAiReportInDb,
  deleteCameraInDb,
  loadAlertClipFramesFromDb,
  logOut,
  registerCameraInDb,
  RegisterCameraInput,
  saveAiReportInDb,
  saveAlertClipFramesInDb,
  SavedAlertReview,
  signInWithGoogleWithResult,
  StoredAiReport,
  subscribeUserAiReports,
  subscribeUserAlerts,
  subscribeUserCameras,
  syncUserProfile,
  updateCameraInDb,
  upsertAlertReviewInDb,
} from './lib/firebase';
import { useLiveCameraAnalyzer } from './hooks/useLiveCameraAnalyzer';
import { usePhoneCameraViewer } from './hooks/usePhoneCameraViewer';
import { AlertManagementView } from './components/AlertManagementView';
import { AlertPopupModal } from './components/AlertPopupModal';
import { AuthModal } from './components/AuthModal';
import { CameraRegisterModal } from './components/CameraRegisterModal';
import { DeleteCameraModal } from './components/DeleteCameraModal';
import { HomePage } from './components/HomePage';
import { IncidentDetailsView } from './components/IncidentDetailsView';
import { MobileCameraPage } from './components/MobileCameraPage';
import { MonitoringView } from './components/MonitoringView';
import { PhoneConnectModal } from './components/PhoneConnectModal';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { VideoUploadModal } from './components/VideoUploadModal';

export default function App() {
  // Хэрэв утасны хөтөч `/mobile?code=123456` хаягаар орвол шууд утасны камер дамжуулагч нээнэ
  const isMobileRoute =
    typeof window !== 'undefined' &&
    (window.location.pathname === '/mobile' ||
      new URLSearchParams(window.location.search).get('mobile') === '1');
  const code =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('code') || ''
      : '';

  return (
    <LanguageProvider>
      {isMobileRoute ? <MobileCameraPage initialCode={code} /> : <SentinelDashboardApp />}
    </LanguageProvider>
  );
}

function SentinelDashboardApp() {
  const { lang, toggleLang } = useLang();

  // 1. Харагдах горим (Dark / Light)
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    }
    return 'dark';
  });

  // 2. Firebase нэвтрэлтийн төлөв
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);

  // 3. Камер ба Анхааруулгын өгөгдөл (Зочин = demo өгөгдөл, Нэвтэрсэн = Firestore өгөгдөл)
  const [demoCameras, setDemoCameras] = useState<CameraItem[]>(() =>
    structuredClone(INITIAL_CAMERAS).map(c => ({...c, motion_status: "Демо камер", timeline: []}))
  );
  const [registeredCameras, setRegisteredCameras] = useState<CameraItem[]>([]);
  const [baseAlerts, setBaseAlerts] = useState<AlertItem[]>([]);
  const [userSessionAlerts, setUserSessionAlerts] = useState<AlertItem[]>([]);
  const [savedReviews, setSavedReviews] = useState<SavedAlertReview[]>([]);
  const [videoClips, setVideoClips] = useState<Record<string, VideoClipItem>>({});
  const [loadingClipIds, setLoadingClipIds] = useState<Record<string, boolean>>({});
  const fetchedClipIdsRef = useRef<Set<string>>(new Set());
  const [storedAiReports, setStoredAiReports] = useState<StoredAiReport[]>([]);
  const [sessionAiReports, setSessionAiReports] = useState<AiIncidentReport[]>([]);
  const [generatingReportAlertId, setGeneratingReportAlertId] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [scrollIncidentReportId, setScrollIncidentReportId] = useState<string | null>(null);
  const [reportToast, setReportToast] = useState<{
    id: number;
    title: string;
    detail: string;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showReportCreatedToast = (report: AiIncidentReport) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setReportToast({
      id: Date.now(),
      title: lang === 'en' ? 'AI report created' : 'Тайлан үүслээ',
      detail: `${report.alert_id} · ${report.detection.camera_id}`,
    });
    toastTimerRef.current = window.setTimeout(() => {
      setReportToast(null);
      toastTimerRef.current = null;
    }, 4200);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // 4. Хуудас ба сонгосон камер / үйл явдал
  const [currentPage, setCurrentPage] = useState<PageKey>(() => {
    if (typeof window === 'undefined') return 'home';
    const pageParam = new URLSearchParams(window.location.search).get('page');
    if (
      pageParam === 'home' ||
      pageParam === 'monitoring' ||
      pageParam === 'alerts' ||
      pageParam === 'reports' ||
      pageParam === 'settings'
    ) {
      return pageParam;
    }
    return 'home';
  });
  const wasSignedInRef = useRef<boolean>(false);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('CAM-01');
  const [selectedAlertId, setSelectedAlertId] = useState<string>('INC-2026-114');

  // 5. Цонх (Modal)-уудын төлөв
  const [seenPopupAlertIds, setSeenPopupAlertIds] = useState<string[]>(['INC-2026-114']);
  const [activePopupAlertId, setActivePopupAlertId] = useState<string | null>(null);
  const [openPhoneDialog, setOpenPhoneDialog] = useState<boolean>(false);
  const [openRegisterDialog, setOpenRegisterDialog] = useState<boolean>(false);
  const [openUploadDialog, setOpenUploadDialog] = useState<boolean>(false);
  const [openAuthDialog, setOpenAuthDialog] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [pendingDeleteCam, setPendingDeleteCam] = useState<{
    kind: 'registered' | 'demo';
    docId?: string;
    cameraId: string;
    name: string;
  } | null>(null);
  const [deletingCam, setDeletingCam] = useState<boolean>(false);

  // 6. Видео клип тоглуулагчийн төлөв
  const [popupPlayClip, setPopupPlayClip] = useState<boolean>(false);
  const [popupScrubSec, setPopupScrubSec] = useState<number>(5.0);
  const [isPlayingEvidence, setIsPlayingEvidence] = useState(false);
  const [scrubSec, setScrubSec] = useState(5.0);

  // 7. Тохиргооны хуудасны санал хүсэлт
  const [settingsFeedback, setSettingsFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  const { scrollYProgress } = useScroll();

  // Утасны камер 6 оронтой кодоор холбох hook
  const {
    phoneCamLabel,
    phonePairingCode,
    phonePairingNote,
    setPhonePairingNote,
    phoneLiveConnected,
    phoneDeviceName,
    phoneLiveStream,
    phoneLiveFrameUrl,
    phonePublicOrigin,
    setPhonePublicOrigin,
    phoneQrUrl,
    generatePairingCode,
    checkPairingStatus,
  } = usePhoneCameraViewer({
    openPhoneDialog,
    onPhoneConnected: (camId) => setSelectedCameraId(camId),
  });

  const [livePhoneTimeline, setLivePhoneTimeline] = useState<TimelineEvent[]>([]);
  const [liveWebcamTimeline, setLiveWebcamTimeline] = useState<TimelineEvent[]>([]);
  const [webcamStream, setWebcamStream] = useState<MediaStream | null>(null);
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const [activeWebcamTargetId, setActiveWebcamTargetId] = useState<string | null>(null);

  const baseCameras = user ? registeredCameras : demoCameras;

  const webcamConnected = Boolean(
    webcamStream && webcamStream.getVideoTracks().some((t) => t.readyState === 'live')
  );

  const effectiveWebcamCameraId = useMemo(() => {
    if (!webcamConnected) return null;
    const onlineUsbCams = baseCameras.filter(
      (c) => c.sourceType === 'usb' && c.status === 'Онлайн'
    );
    if (onlineUsbCams.length === 0) return null;
    if (
      activeWebcamTargetId &&
      onlineUsbCams.some((c) => c.camera_id === activeWebcamTargetId)
    ) {
      return activeWebcamTargetId;
    }
    if (onlineUsbCams.some((c) => c.camera_id === selectedCameraId)) {
      return selectedCameraId;
    }
    return onlineUsbCams[0].camera_id;
  }, [webcamConnected, baseCameras, activeWebcamTargetId, selectedCameraId]);

  const stopWebcam = () => {
    if (webcamStream) {
      webcamStream.getTracks().forEach((t) => t.stop());
    }
    setWebcamStream(null);
    setActiveWebcamTargetId(null);
    setWebcamError(null);
  };

  useEffect(() => {
    return () => {
      if (webcamStream) {
        webcamStream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [webcamStream]);

  useEffect(() => {
    if (webcamConnected && !effectiveWebcamCameraId) {
      stopWebcam();
    }
  }, [webcamConnected, effectiveWebcamCameraId]);

  const startWebcamForCamera = async (targetCamId: string): Promise<boolean> => {
    if (webcamConnected && webcamStream) {
      setActiveWebcamTargetId(targetCamId);
      setSelectedCameraId(targetCamId);
      setWebcamError(null);
      return true;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setWebcamError(
        lang === 'en'
          ? 'Browser camera access is unavailable.'
          : 'Энэ хөтөч дээр камер асаах боломжгүй байна.'
      );
      return false;
    }

    try {
      setWebcamError(null);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          aspectRatio: { ideal: 16 / 9 },
          frameRate: { ideal: 20, max: 30 },
        },
        audio: false,
      });
      setWebcamStream(stream);
      setActiveWebcamTargetId(targetCamId);
      setSelectedCameraId(targetCamId);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/NotAllowed|Permission/i.test(msg)) {
        setWebcamError(
          lang === 'en'
            ? 'Camera permission denied. Allow camera access in your browser.'
            : 'Компьютерийн камер ашиглах зөвшөөрөл татгалзлаа. Хөтчийн тохиргооноос зөвшөөрнө үү.'
        );
      } else {
        setWebcamError(
          lang === 'en'
            ? 'Could not start computer camera. Check if another app is using it.'
            : 'Компьютерийн камер нээж чадсангүй. Өөр програм камер ашиглаагүй эсэхийг шалгана уу.'
        );
      }
      return false;
    }
  };

  const activeLiveCamera = useMemo(() => {
    const usbCam = effectiveWebcamCameraId
      ? baseCameras.find((c) => c.camera_id === effectiveWebcamCameraId)
      : undefined;

    if (
      selectedCameraId === effectiveWebcamCameraId &&
      effectiveWebcamCameraId &&
      webcamConnected &&
      webcamStream
    ) {
      return {
        connected: true,
        cameraId: effectiveWebcamCameraId,
        cameraLabel:
          usbCam?.location || (lang === 'en' ? 'Computer Camera' : 'Компьютерийн камер'),
        stream: webcamStream,
        frameUrl: null as string | null,
      };
    }
    if (selectedCameraId === 'CAM-MOBILE' && phoneLiveConnected) {
      return {
        connected: true,
        cameraId: 'CAM-MOBILE',
        cameraLabel: phoneDeviceName || (lang === 'en' ? 'Phone Camera' : 'Утасны камер'),
        stream: phoneLiveStream,
        frameUrl: phoneLiveFrameUrl,
      };
    }
    if (effectiveWebcamCameraId && webcamConnected && webcamStream) {
      return {
        connected: true,
        cameraId: effectiveWebcamCameraId,
        cameraLabel:
          usbCam?.location || (lang === 'en' ? 'Computer Camera' : 'Компьютерийн камер'),
        stream: webcamStream,
        frameUrl: null as string | null,
      };
    }
    if (phoneLiveConnected) {
      return {
        connected: true,
        cameraId: 'CAM-MOBILE',
        cameraLabel: phoneDeviceName || (lang === 'en' ? 'Phone Camera' : 'Утасны камер'),
        stream: phoneLiveStream,
        frameUrl: phoneLiveFrameUrl,
      };
    }
    return {
      connected: false,
      cameraId: 'CAM-MOBILE',
      cameraLabel: lang === 'en' ? 'Live Camera' : 'Шууд камер',
      stream: null as MediaStream | null,
      frameUrl: null as string | null,
    };
  }, [
    baseCameras,
    selectedCameraId,
    effectiveWebcamCameraId,
    webcamConnected,
    webcamStream,
    phoneLiveConnected,
    phoneDeviceName,
    phoneLiveStream,
    phoneLiveFrameUrl,
    lang,
  ]);

  // Утас болон компьютерийн шууд камераас хөдөлгөөний сэжигтэй үйлдэл илрүүлэх hook
  const {
    aiEnabled: liveAiEnabled,
    setAiEnabled: setLiveAiEnabled,
    threshold: liveAiThreshold,
    setThreshold: setLiveAiThreshold,
    liveScore: liveAiScore,
    liveStatus: liveAiStatus,
    liveRisk: liveAiRisk,
    livePoses,
    liveFlaggedIds,
    livePersonAiMap,
  } = useLiveCameraAnalyzer({
    liveConnected: activeLiveCamera.connected,
    cameraId: activeLiveCamera.cameraId,
    cameraLabel: activeLiveCamera.cameraLabel,
    liveStream: activeLiveCamera.stream,
    liveFrameUrl: activeLiveCamera.frameUrl,
    onAnomalyDetected: (newAlert, newClip) => {
      if (user) {
        setUserSessionAlerts((prev) => [newAlert, ...prev]);
        fetchedClipIdsRef.current.add(newAlert.alert_id);
        const ownerUid = user.uid;
        void upsertAlertReviewInDb(
          ownerUid,
          newAlert,
          newAlert.review_status,
          newAlert.employee_notes,
          newAlert.timestamp
        )
          .then(() => {
            if (newClip.live_frames && newClip.live_frames.length > 0) {
              return saveAlertClipFramesInDb(
                ownerUid,
                newAlert.alert_id,
                {
                  clipWindow: newClip.clip_window,
                  durationSec: newClip.duration_seconds,
                  preSec: newClip.pre_seconds,
                  eventOffsetSec: newClip.event_offset_sec,
                },
                newClip.live_frames
              );
            }
            return 0;
          })
          .catch((err) => console.error('Save live alert error:', err));
      } else {
        setBaseAlerts((prev) => [newAlert, ...prev]);
      }

      setVideoClips((prev) => ({ ...prev, [newClip.clip_id]: newClip }));
      setSelectedAlertId(newAlert.alert_id);
      setPopupPlayClip(false);
      setPopupScrubSec(newClip.event_offset_sec);
      setSeenPopupAlertIds((prev) =>
        prev.includes(newAlert.alert_id) ? prev : [...prev, newAlert.alert_id]
      );
      const timelineEntry: TimelineEvent = {
        time: newAlert.timestamp.slice(11),
        event: `${newAlert.movement_summary} (${newAlert.alert_id})`,
        score: newAlert.ml_score,
        risk: newAlert.risk_level,
      };
      if (newAlert.camera_id === 'CAM-MOBILE') {
        setLivePhoneTimeline((prev) => [timelineEntry, ...prev.slice(0, 14)]);
      } else {
        setLiveWebcamTimeline((prev) => [timelineEntry, ...prev.slice(0, 14)]);
      }
      setActivePopupAlertId(newAlert.alert_id);
    },
    onAppendClipFrame: (clipId, frameUrl) => {
      setVideoClips((prev) => {
        const existing = prev[clipId];
        if (!existing) return prev;
        const nextFrames = [...(existing.live_frames || []), frameUrl].slice(0, 48);
        return {
          ...prev,
          [clipId]: {
            ...existing,
            live_frames: nextFrames,
          },
        };
      });
    },
    onFinalizeClipFrames: (finalAlert, finalClip, frames) => {
      if (!user || frames.length === 0) return;
      const ownerUid = user.uid;
      void saveAlertClipFramesInDb(
        ownerUid,
        finalAlert.alert_id,
        {
          clipWindow: finalClip.clip_window,
          durationSec: finalClip.duration_seconds,
          preSec: finalClip.pre_seconds,
          eventOffsetSec: finalClip.event_offset_sec,
        },
        frames
      ).catch((err) => console.error('Finalize live clip frames error:', err));
    },
  });

  // Идэвхтэй камеруудын жагсаалт (+ холбогдсон утасны камер болон идэвхтэй USB камер)
  const cameras = useMemo(() => {
    const mappedBase = baseCameras.map((c) => {
      if (effectiveWebcamCameraId && c.camera_id === effectiveWebcamCameraId) {
        return {
          ...c,
          motion_status:
            activeLiveCamera.cameraId === c.camera_id ? liveAiStatus : 'Шууд камер',
          last_frame_time: 'Шууд урсгал',
          timeline: liveWebcamTimeline.length > 0 ? liveWebcamTimeline : c.timeline,
        };
      }
      return c;
    });

    if (!phoneLiveConnected) return mappedBase;

    const mobileCam: CameraItem = {
      camera_id: 'CAM-MOBILE',
      name: `CAM-MOBILE — ${phoneCamLabel.trim() || phoneDeviceName}`,
      location: phoneDeviceName || 'Утасны камер',
      status: 'Онлайн',
      motion_status:
        activeLiveCamera.cameraId === 'CAM-MOBILE' ? liveAiStatus : 'Шууд камер',
      fps: 15,
      resolution: '1280x720',
      last_frame_time: 'Шууд урсгал',
      sourceType: 'webrtc',
      isRegistered: false,
      timeline: livePhoneTimeline,
    };

    return [mobileCam, ...mappedBase.filter((c) => c.camera_id !== 'CAM-MOBILE')];
  }, [
    baseCameras,
    effectiveWebcamCameraId,
    phoneLiveConnected,
    phoneCamLabel,
    phoneDeviceName,
    activeLiveCamera.cameraId,
    liveAiStatus,
    livePhoneTimeline,
    liveWebcamTimeline,
  ]);

  const navItems = useMemo<{ key: PageKey; label: string; icon: React.ReactNode }[]>(
    () => [
      { key: 'home', label: lang === 'mn' ? 'Нүүр' : 'Home', icon: <Home className="w-5 h-5" /> },
      { key: 'monitoring', label: lang === 'mn' ? 'Хяналт' : 'Monitor', icon: <Video className="w-5 h-5" /> },
      { key: 'alerts', label: lang === 'mn' ? 'Анхааруулга' : 'Alerts', icon: <Bell className="w-5 h-5" /> },
      { key: 'reports', label: lang === 'mn' ? 'Тайлан' : 'Reports', icon: <BarChart3 className="w-5 h-5" /> },
      { key: 'settings', label: lang === 'mn' ? 'Тохиргоо' : 'Settings', icon: <Settings className="w-5 h-5" /> },
    ],
    [lang]
  );

  const visibleNavItems = useMemo(
    () => (user ? navItems.filter((item) => item.key !== 'home') : navItems),
    [user, navItems]
  );

  // Анхааруулгын жагсаалтыг нэгтгэж эрэмбэлэх (Шалгах шаардлагатай -> Шинэ огноо)
  const alerts = useMemo(() => {
    if (user) {
      const firestoreById = new Map(savedReviews.map((r) => [r.alertId, r]));
      const mergedMap = new Map<string, AlertItem>();

      savedReviews.forEach((r) => {
        mergedMap.set(r.alertId, {
          alert_id: r.alertId,
          timestamp: r.timestampLabel || r.reviewedAt || formatNowTimestamp(),
          camera_id: r.cameraId,
          camera_name: r.cameraName,
          camera_location: r.cameraLocation,
          video_clip_id: r.hasClip ? r.alertId : '',
          ml_score: r.mlScore,
          logistic_regression_score: null,
          random_forest_score: null,
          risk_level: r.riskLevel,
          review_status: r.reviewStatus,
          is_new: r.reviewStatus === 'Шалгах шаардлагатай',
          has_saved_clip: Boolean(r.hasClip),
          movement_summary: r.movementSummary,
          movement_features: {
            orientation_changes_count: 2,
            hand_duration_sec: 1.8,
            sequence_duration_sec: 3.0,
            body_orientation_changes: 'PoseLift траекторид хөдөлгөөний өөрчлөлт илэрсэн',
            hand_position_changes: 'Гарын байрлалын өөрчлөлт бүртгэгдсэн',
            movement_sequence: 'Орсон → Шалгагдсан цонх → Гарсан',
            movement_duration: '3.0 секунд',
          },
          genai_explanation: r.movementSummary,
          employee_notes: r.employeeNotes,
          reviewed_at: r.reviewedAt,
          review_history: r.reviewedAt
            ? [
                {
                  reviewed_at: r.reviewedAt,
                  reviewed_by: user.displayName || 'Хэрэглэгч',
                  status: r.reviewStatus,
                  notes: r.employeeNotes,
                },
              ]
            : [],
        });
      });

      userSessionAlerts.forEach((sessionItem) => {
        const saved = firestoreById.get(sessionItem.alert_id);
        mergedMap.set(
          sessionItem.alert_id,
          saved
            ? {
                ...sessionItem,
                review_status: saved.reviewStatus,
                employee_notes: saved.employeeNotes,
                reviewed_at: saved.reviewedAt || sessionItem.reviewed_at,
                is_new: saved.reviewStatus === 'Шалгах шаардлагатай',
                has_saved_clip: Boolean(saved.hasClip || sessionItem.has_saved_clip),
              }
            : sessionItem
        );
      });

      return Array.from(mergedMap.values()).sort((a, b) => {
        const aPend = a.review_status === 'Шалгах шаардлагатай' ? 0 : 1;
        const bPend = b.review_status === 'Шалгах шаардлагатай' ? 0 : 1;
        if (aPend !== bPend) return aPend - bPend;
        return b.timestamp.localeCompare(a.timestamp);
      });
    }

    return [...baseAlerts].sort((a, b) => {
      const aPend = a.review_status === 'Шалгах шаардлагатай' ? 0 : 1;
      const bPend = b.review_status === 'Шалгах шаардлагатай' ? 0 : 1;
      if (aPend !== bPend) return aPend - bPend;
      return b.timestamp.localeCompare(a.timestamp);
    });
  }, [user, savedReviews, userSessionAlerts, baseAlerts]);

  const demoReportAlerts = useMemo(() => createDemoReportAlerts(), []);

  const suggestedCameraId = useMemo(() => {
    const usedNums = new Set<number>();
    cameras.forEach((c) => {
      const m = /^CAM-(\d+)$/i.exec(c.camera_id);
      if (m) usedNums.add(Number(m[1]));
    });
    let next = 1;
    while (usedNums.has(next)) next += 1;
    return `CAM-${String(next).padStart(2, '0')}`;
  }, [cameras]);

  // Dark/Light горимыг HTML class болон localStorage-д хадгалах
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');

    try {
      localStorage.setItem('sentinel-theme', theme);
    } catch {
      // Storage алдааг алгасах
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#040503' : '#efece6');
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  // Firebase Auth төлөв дагах
  useEffect(() => {
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        wasSignedInRef.current = true;
        setCurrentPage((prev) => (prev === 'home' ? 'monitoring' : prev));
        void syncUserProfile(nextUser).catch((err) => console.error('Profile sync error:', err));
      } else {
        setRegisteredCameras([]);
        setSavedReviews([]);
        setUserSessionAlerts([]);
        setStoredAiReports([]);
        setSessionAiReports([]);
        setReportError(null);
        fetchedClipIdsRef.current.clear();
        setLoadingClipIds({});
        if (wasSignedInRef.current) {
          wasSignedInRef.current = false;
          setCurrentPage('home');
        }
      }
    });
  }, []);

  // Сонгосон камер устгагдвал автоматаар эхний камер руу шилжүүлэх
  useEffect(() => {
    if (cameras.length === 0) {
      setSelectedCameraId('');
      return;
    }
    if (!cameras.some((c) => c.camera_id === selectedCameraId)) {
      setSelectedCameraId(cameras[0].camera_id);
    }
  }, [cameras, selectedCameraId]);

  // Нэвтэрсэн хэрэглэгчийн камер болон анхааруулгыг Firestore-оос шууд унших
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsubCams = subscribeUserCameras(uid, setRegisteredCameras);
    const unsubAlerts = subscribeUserAlerts(uid, setSavedReviews);
    const unsubReports = subscribeUserAiReports(uid, setStoredAiReports);
    return () => {
      unsubCams();
      unsubAlerts();
      unsubReports();
    };
  }, [authReady, uid]);

  // Бодит цаг шинэчлэх
  const [nowDisplay, setNowDisplay] = useState(() => formatNowTimestamp());
  useEffect(() => {
    const id = setInterval(() => setNowDisplay(formatNowTimestamp()), 1000);
    return () => clearInterval(id);
  }, []);

  // Видео клип тоглуулагчийн таймер
  const activeAlert = useMemo(
    () => alerts.find((a) => a.alert_id === selectedAlertId) ?? alerts[0],
    [alerts, selectedAlertId]
  );
  const popupAlert = useMemo(
    () => (activePopupAlertId ? alerts.find((a) => a.alert_id === activePopupAlertId) ?? null : null),
    [alerts, activePopupAlertId]
  );

  // Firebase-д хадгалсан бичлэгийн кадруудыг тухайн анхааруулгыг нээхэд нэг удаа ачаалж cache хийх
  useEffect(() => {
    if (!uid) return;
    const candidates = [activeAlert, popupAlert].filter((a): a is AlertItem => Boolean(a));
    for (const target of candidates) {
      if (!target.has_saved_clip) continue;
      const clipKey = target.video_clip_id || target.alert_id;
      const existingClip = videoClips[clipKey];
      if (existingClip?.live_frames?.length || existingClip?.video_url) continue;
      if (fetchedClipIdsRef.current.has(target.alert_id)) continue;

      fetchedClipIdsRef.current.add(target.alert_id);
      const savedMeta = savedReviews.find((r) => r.alertId === target.alert_id);
      setLoadingClipIds((prev) => ({ ...prev, [target.alert_id]: true }));

      void loadAlertClipFramesFromDb(uid, target.alert_id)
        .then((frames) => {
          if (frames.length === 0) return;
          const duration = savedMeta?.clipDurationSec || 10.0;
          const pre = savedMeta?.clipPreSec || 5;
          const offset = savedMeta?.clipEventOffsetSec || pre;
          const clipObj: VideoClipItem = {
            clip_id: clipKey,
            camera_id: target.camera_id,
            camera_location: target.camera_location,
            source_type: 'demo_clip',
            video_url: '',
            live_frames: frames,
            event_frame_index: Math.min(
              frames.length - 1,
              Math.max(0, Math.round((offset / Math.max(0.1, duration)) * (frames.length - 1)))
            ),
            pre_seconds: pre,
            post_seconds: Math.max(1, Math.round(duration - pre)),
            event_offset_sec: offset,
            duration_seconds: duration,
            clip_window: savedMeta?.clipWindow || `Хадгалсан бичлэг · ${target.timestamp}`,
            event_timestamp: target.timestamp,
          };
          setVideoClips((prev) => ({ ...prev, [clipKey]: clipObj }));
        })
        .catch((err) => {
          fetchedClipIdsRef.current.delete(target.alert_id);
          console.error('Load saved clip frames error:', err);
        })
        .finally(() => {
          setLoadingClipIds((prev) => {
            const next = { ...prev };
            delete next[target.alert_id];
            return next;
          });
        });
    }
  }, [uid, activeAlert, popupAlert, videoClips, savedReviews]);

  useEffect(() => {
    if (!isPlayingEvidence || !activeAlert) return;
    const dur = videoClips[activeAlert.video_clip_id]?.duration_seconds || 13.0;
    const id = setInterval(() => {
      setScrubSec((prev) => (prev >= dur ? 0.0 : Number((prev + 0.1).toFixed(1))));
    }, 100);
    return () => clearInterval(id);
  }, [isPlayingEvidence, activeAlert, videoClips]);

  useEffect(() => {
    if (!popupPlayClip || !popupAlert) return;
    const dur = videoClips[popupAlert.video_clip_id]?.duration_seconds || 13.0;
    const id = setInterval(() => {
      setPopupScrubSec((prev) => (prev >= dur ? 0.0 : Number((prev + 0.1).toFixed(1))));
    }, 100);
    return () => clearInterval(id);
  }, [popupPlayClip, popupAlert, videoClips]);

  // Escape товч дарахад бүх modal хаах
  useEffect(() => {
    if (
      !openPhoneDialog &&
      !openRegisterDialog &&
      !openUploadDialog &&
      !openAuthDialog &&
      !pendingDeleteCam &&
      !popupAlert
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenPhoneDialog(false);
        setOpenRegisterDialog(false);
        setOpenUploadDialog(false);
        setOpenAuthDialog(false);
        setPendingDeleteCam(null);
        setActivePopupAlertId(null);
        setPopupPlayClip(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    openPhoneDialog,
    openRegisterDialog,
    openUploadDialog,
    openAuthDialog,
    pendingDeleteCam,
    popupAlert,
  ]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [currentPage]);

  const sortedByDateDesc = useMemo(
    () => [...alerts].sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    [alerts]
  );

  const isMonitoringView =
    currentPage === 'monitoring' ||
    currentPage === 'dashboard' ||
    (Boolean(user) && currentPage === 'home');

  const demoAutoTriggeredRef = useRef<boolean>(false);

  // Хяналтын дэлгэц дээр шинэ анхааруулга орж ирвэл popup харуулах
  useEffect(() => {
    if (!isMonitoringView || activePopupAlertId !== null) return;
    const firstUnseen = sortedByDateDesc.find(
      (a) =>
        a.is_new &&
        a.review_status === 'Шалгах шаардлагатай' &&
        !seenPopupAlertIds.includes(a.alert_id)
    );
    if (firstUnseen) {
      setSeenPopupAlertIds((prev) => [...prev, firstUnseen.alert_id]);
      setActivePopupAlertId(firstUnseen.alert_id);
    }
  }, [isMonitoringView, activePopupAlertId, sortedByDateDesc, seenPopupAlertIds]);

  const pendingCamIds = useMemo(
    () =>
      new Set(
        alerts.filter((a) => a.review_status === 'Шалгах шаардлагатай').map((a) => a.camera_id)
      ),
    [alerts]
  );
  const pendingCount = useMemo(
    () => alerts.filter((a) => a.review_status === 'Шалгах шаардлагатай').length,
    [alerts]
  );
  const onlineCameraCount = useMemo(
    () => cameras.filter((c) => c.status === 'Онлайн').length,
    [cameras]
  );
  const selectedCamera = cameras.find((c) => c.camera_id === selectedCameraId) ?? cameras[0] ?? null;

  // --- Үйлдэл (Action) функцүүд ---
  const handleOpenAuth = (mode: 'login' | 'register' = 'login') => {
    setActivePopupAlertId(null);
    setAuthModalMode(mode);
    setOpenAuthDialog(true);
  };

  const handleGoogleSignIn = async (): Promise<AuthActionResult> => {
    setAuthLoading(true);
    try {
      return await signInWithGoogleWithResult();
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await logOut();
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  };

  const handleRegisterCamera = async (
    input: RegisterCameraInput
  ): Promise<{ ok: boolean; msg: string }> => {
    const cleanCamId = input.cameraId.trim().toUpperCase();
    const cleanLoc = input.location.trim();

    if (!user) {
      const demoCam: CameraItem = {
        camera_id: cleanCamId,
        name: `${cleanCamId} — ${cleanLoc}`,
        location: cleanLoc,
        status: input.status,
        motion_status: input.status === 'Офлайн' ? 'Холболт тасарсан' : 'Хэвийн',
        fps: input.fps,
        resolution: input.resolution,
        last_frame_time: formatNowTimestamp(),
        timeline: [
          {
            time: formatNowTimestamp().slice(11),
            event: 'Демо горимд түр бүртгэгдсэн суваг',
            score: 0.18,
            risk: 'Бага',
          },
        ],
        sourceType: input.sourceType,
        streamUrl: input.streamUrl || '',
        isRegistered: false,
      };
      setDemoCameras((prev) => [...prev, demoCam]);
      setSelectedCameraId(cleanCamId);
      if (input.sourceType === 'usb' && input.status === 'Онлайн') {
        void startWebcamForCamera(cleanCamId);
      }
      return {
        ok: true,
        msg:
          lang === 'mn'
            ? `${cleanCamId} — ${cleanLoc} демо горимд нэмэгдлээ (хадгалах бол нэвтэрнэ үү).`
            : `${cleanCamId} — ${cleanLoc} added to demo mode (sign in to save).`,
      };
    }

    try {
      const createdId = await registerCameraInDb(user.uid, input);
      setSelectedCameraId(createdId);
      if (input.sourceType === 'usb' && input.status === 'Онлайн') {
        void startWebcamForCamera(createdId);
      }
      return {
        ok: true,
        msg:
          lang === 'mn'
            ? `${createdId} — ${cleanLoc} амжилттай бүртгэгдлээ.`
            : `${createdId} — ${cleanLoc} added.`,
      };
    } catch (err) {
      console.error('Register camera failed:', err);
      const raw = err instanceof Error ? err.message : String(err);
      if (/permission|insufficient/i.test(raw)) {
        return {
          ok: false,
          msg:
            lang === 'mn'
              ? 'Firestore хандах эрх хүрэлцэхгүй байна. Дахин нэвтэрч оролдоно уу.'
              : 'Missing database permissions. Please sign in again.',
        };
      }
      if (/quota|resource-exhausted/i.test(raw)) {
        return {
          ok: false,
          msg:
            lang === 'mn'
              ? 'Firestore өдрийн бичих квот хэтэрсэн байна (маргааш шинэчлэгдэнэ).'
              : 'Daily write limit reached. Quota resets tomorrow.',
        };
      }
      if (/offline|unavailable|network|timeout/i.test(raw)) {
        return {
          ok: false,
          msg:
            lang === 'mn'
              ? 'Интернэт эсвэл Firebase сервертэй холбогдож чадсангүй. Сүлжээгээ шалгаад дахин оролдоно уу.'
              : 'Unable to reach the server. Check your connection and try again.',
        };
      }
      return {
        ok: false,
        msg:
          lang === 'mn'
            ? 'Камер бүртгэх үед алдаа гарлаа. Дахин оролдоно уу.'
            : "Couldn't add camera. Please try again.",
      };
    }
  };

  const confirmDeleteCamera = async () => {
    if (!pendingDeleteCam) return;
    setDeletingCam(true);
    try {
      if (pendingDeleteCam.kind === 'registered' && pendingDeleteCam.docId) {
        await deleteCameraInDb(pendingDeleteCam.docId);
      } else {
        setDemoCameras((prev) => prev.filter((c) => c.camera_id !== pendingDeleteCam.cameraId));
      }
      if (selectedCameraId === pendingDeleteCam.cameraId) {
        const nextCam = cameras.find((c) => c.camera_id !== pendingDeleteCam.cameraId);
        setSelectedCameraId(nextCam?.camera_id || '');
      }
      setPendingDeleteCam(null);
    } catch (err) {
      console.error('Delete camera error:', err);
    } finally {
      setDeletingCam(false);
    }
  };

  const handleSimulateDetection = (
    camId: string,
    openIncidentDirectly = false,
    presetClipId?: string
  ) => {
    const targetCam =
      cameras.find((c) => c.camera_id === camId) ||
      cameras.find((c) => c.status === 'Онлайн') ||
      cameras[0];
    const resolvedCamId = targetCam?.camera_id || camId || 'CAM-02';
    const resolvedLoc = targetCam?.location || 'Гол тавиур';
    const resolvedName = targetCam?.name || `${resolvedCamId} — ${resolvedLoc}`;

    const seqId =
      presetClipId && POSELIFT_TEST_CLIPS[presetClipId]
        ? presetClipId
        : ALERT_POSELIFT_SEQUENCE_IDS[alerts.length % ALERT_POSELIFT_SEQUENCE_IDS.length];
    const clipData = POSELIFT_TEST_CLIPS[seqId] || Object.values(POSELIFT_TEST_CLIPS)[0];
    const scored = scorePoseLiftClipWithModel(clipData);

    const nowStr = formatNowTimestamp();
    const maxNum = alerts.reduce((mx, a) => {
      const m = /^INC-\d{4}-(\d+)$/i.exec(a.alert_id);
      return m ? Math.max(mx, Number(m[1])) : mx;
    }, 114);
    const nextNum = maxNum + 1;
    const clipId = `CLIP-${resolvedCamId.replace(/[^A-Z0-9]/gi, '')}-${nextNum}`;
    const alertId = `INC-2026-${nextNum}`;

    const newClip: VideoClipItem = {
      clip_id: clipId,
      poselift_clip_id: clipData.clipId,
      camera_id: resolvedCamId,
      camera_location: resolvedLoc,
      source_type: targetCam?.status === 'Офлайн' ? 'unavailable' : 'demo_clip',
      video_url: '',
      pre_seconds: 5,
      post_seconds: 5,
      event_offset_sec: scored.peakOffsetSec,
      duration_seconds: targetCam?.status === 'Офлайн' ? 0.0 : 13.0,
      clip_window: `PoseLift Test ${clipData.clipId} · ${nowStr.slice(11)} (-5с / +5с)`,
      event_timestamp: nowStr,
    };

    const scorePct = Math.round(scored.peakAiScore * 100);
    const summaryMn = `${clipData.descMn} (Dec04_1858 NLL ${scored.peakNll.toFixed(
      2
    )} · AI ${scorePct}%, ${scored.personCount} хүн)`;

    const newAlert: AlertItem = {
      alert_id: alertId,
      timestamp: nowStr,
      camera_id: resolvedCamId,
      camera_name: resolvedName,
      camera_location: resolvedLoc,
      video_clip_id: clipId,
      ml_score: scored.peakAiScore,
      logistic_regression_score: null,
      random_forest_score: null,
      risk_level: scored.riskLevel,
      review_status: 'Шалгах шаардлагатай',
      is_new: true,
      movement_summary: summaryMn,
      movement_features: {
        orientation_changes_count: scored.torsoTurns,
        hand_duration_sec: 2.2,
        sequence_duration_sec: 3.0,
        body_orientation_changes: `Их бие ${scored.torsoTurns} удаа эргэсэн (Peak NLL ${scored.peakNll.toFixed(3)})`,
        hand_position_changes: `Гарын харьцангуй хурд ${scored.wristSpeed.toFixed(2)}x · ${scored.personCount} хүний траектор`,
        movement_sequence: `Өмнө (-5с) → Оргил (${scored.peakOffsetSec.toFixed(1)}с) → Дараа (+5с)`,
        movement_duration: '13.0 секунд (PoseLift ±5с цонх)',
      },
      genai_explanation: summaryMn,
      employee_notes: '',
      reviewed_at: '',
      review_history: [],
    };

    if (user) {
      setUserSessionAlerts((prev) => [newAlert, ...prev]);
      void upsertAlertReviewInDb(
        user.uid,
        newAlert,
        newAlert.review_status,
        newAlert.employee_notes,
        newAlert.timestamp
      ).catch((err) => console.error('Save demo alert error:', err));
    } else {
      setBaseAlerts((prev) => [newAlert, ...prev]);
      setDemoCameras((prev) =>
        prev.map((c) =>
          c.camera_id === resolvedCamId
            ? {
                ...c,
                motion_status:
                  scored.riskLevel === 'Өндөр' ? 'Анхааруулгатай' : 'Хэвийн бус хөдөлгөөн',
                last_frame_time: nowStr,
                timeline: [
                  {
                    time: nowStr.slice(11),
                    event: summaryMn,
                    score: scored.peakAiScore,
                    risk: scored.riskLevel,
                  },
                  ...c.timeline.slice(0, 11),
                ],
              }
            : c
        )
      );
    }

    setVideoClips((prev) => ({ ...prev, [clipId]: newClip }));
    setSelectedCameraId(resolvedCamId);
    setSelectedAlertId(alertId);

    if (openIncidentDirectly) {
      setScrubSec(Math.max(0, Number((scored.peakOffsetSec - 1.5).toFixed(1))));
      setIsPlayingEvidence(false);
      setActivePopupAlertId(null);
      setSeenPopupAlertIds((prev) => (prev.includes(alertId) ? prev : [...prev, alertId]));
      setCurrentPage('incident_details');
    } else {
      setPopupPlayClip(false);
      setPopupScrubSec(scored.peakOffsetSec);
      setSeenPopupAlertIds((prev) => (prev.includes(alertId) ? prev : [...prev, alertId]));
      setActivePopupAlertId(alertId);
    }
  };

  // Демо горимд хяналтын дэлгэц нээх үед PoseLift сэжигтэй хөдөлгөөн илэрмэгц автоматаар анхааруулга илгээх
  useEffect(() => {
    if (user || !isMonitoringView || demoAutoTriggeredRef.current || baseAlerts.length > 0) {
      return;
    }
    const timer = setTimeout(() => {
      if (demoAutoTriggeredRef.current) return;
      demoAutoTriggeredRef.current = true;
      const targetCam = selectedCameraId === 'CAM-02' ? 'CAM-02' : 'CAM-01';
      const presetClip = targetCam === 'CAM-02' ? '03_0267' : '01_0245';
      handleSimulateDetection(targetCam, false, presetClip);
    }, 1600);
    return () => clearTimeout(timer);
  }, [user, isMonitoringView, baseAlerts.length, selectedCameraId]);

  const handleOpenIncident = (alertId: string, camId?: string) => {
    const targetAlert = alerts.find((a) => a.alert_id === alertId);
    const targetClip = targetAlert ? videoClips[targetAlert.video_clip_id] : undefined;
    setSelectedAlertId(alertId);
    if (camId) setSelectedCameraId(camId);
    setScrubSec(targetClip ? targetClip.event_offset_sec : 5.0);
    setIsPlayingEvidence(false);
    setActivePopupAlertId(null);
    setPopupPlayClip(false);
    setCurrentPage('incident_details');
  };

  const extractKeyframesFromVideoUrl = async (
    videoUrl: string,
    durationSec: number,
    count = 12
  ): Promise<string[]> => {
    if (!videoUrl || typeof document === 'undefined') return [];
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = 'anonymous';
    video.src = videoUrl;
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Video load timeout')), 6000);
        video.onloadedmetadata = () => {
          clearTimeout(timer);
          resolve();
        };
        video.onerror = () => {
          clearTimeout(timer);
          reject(new Error('Video load error'));
        };
      });
      const dur = Math.max(0.5, video.duration || durationSec || 6);
      const natW = video.videoWidth || 640;
      const natH = video.videoHeight || 360;
      const scale = Math.min(1, 360 / Math.max(1, natW));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(160, Math.round(natW * scale));
      canvas.height = Math.max(90, Math.round(natH * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return [];

      const frames: string[] = [];
      for (let i = 0; i < count; i++) {
        const t = Math.min(dur - 0.05, Math.max(0, (i / Math.max(1, count - 1)) * (dur - 0.1)));
        video.currentTime = t;
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 700);
          video.onseeked = () => {
            clearTimeout(timer);
            resolve();
          };
        });
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        frames.push(canvas.toDataURL('image/jpeg', 0.52));
      }
      return frames;
    } catch {
      return [];
    } finally {
      video.src = '';
    }
  };

  const handleVideoAnalysisComplete = (
    newAlert: AlertItem,
    newClip: VideoClipItem,
    generatedReport?: AiIncidentReport
  ) => {
    const hasUploadedVideo = Boolean(newClip.video_url);
    const alertWithClipFlag: AlertItem =
      user && hasUploadedVideo ? { ...newAlert, has_saved_clip: true } : newAlert;
    if (user) {
      setUserSessionAlerts((prev) => [alertWithClipFlag, ...prev]);
      if (hasUploadedVideo) {
        fetchedClipIdsRef.current.add(newAlert.alert_id);
      }
      const ownerUid = user.uid;
      void upsertAlertReviewInDb(
        ownerUid,
        alertWithClipFlag,
        alertWithClipFlag.review_status,
        alertWithClipFlag.employee_notes,
        alertWithClipFlag.timestamp
      )
        .then(async () => {
          const frames = hasUploadedVideo
            ? await extractKeyframesFromVideoUrl(newClip.video_url, newClip.duration_seconds, 12)
            : [];
          if (frames.length > 0) {
            await saveAlertClipFramesInDb(
              ownerUid,
              newAlert.alert_id,
              {
                clipWindow: newClip.clip_window,
                durationSec: newClip.duration_seconds,
                preSec: newClip.pre_seconds,
                eventOffsetSec: newClip.event_offset_sec,
              },
              frames
            );
          }
        })
        .catch((err) => console.error('Save uploaded alert error:', err));
    } else {
      setBaseAlerts((prev) => [newAlert, ...prev]);
    }
    if (generatedReport) {
      setSessionAiReports((prev) => [
        generatedReport,
        ...prev.filter((r) => r.alert_id !== generatedReport.alert_id),
      ]);
      if (user) {
        void saveAiReportInDb(user.uid, generatedReport).catch((err) =>
          console.error('Save modal AI report error:', err)
        );
      }
    }
    setVideoClips((prev) => ({ ...prev, [newClip.clip_id]: newClip }));
    setSelectedAlertId(newAlert.alert_id);
    setSeenPopupAlertIds((prev) =>
      prev.includes(newAlert.alert_id) ? prev : [...prev, newAlert.alert_id]
    );
    setScrubSec(Math.max(0, Number((newClip.event_offset_sec - 1.5).toFixed(1))));
    setIsPlayingEvidence(false);
    setActivePopupAlertId(null);
    setOpenUploadDialog(false);
    setCurrentPage('incident_details');
  };

  const handleSaveReview = async (
    alertId: string,
    status: ReviewStatus,
    notes: string
  ): Promise<{ ok: boolean; msg: string }> => {
    const reviewedAt = formatNowTimestamp();
    const targetAlert = alerts.find((a) => a.alert_id === alertId) ?? alerts[0];
    const historyEntry = {
      reviewed_at: reviewedAt,
      reviewed_by: user?.displayName || 'Ээлжийн менежер',
      status,
      notes,
    };

    if (user && targetAlert) {
      try {
        await upsertAlertReviewInDb(user.uid, targetAlert, status, notes, reviewedAt);
      } catch (err) {
        console.error('Review save error:', err);
      }
    }

    const applyUpdate = (list: AlertItem[]) =>
      list.map((a) =>
        a.alert_id === alertId
          ? {
              ...a,
              review_status: status,
              employee_notes: notes,
              is_new: false,
              reviewed_at: reviewedAt,
              review_history: [historyEntry, ...a.review_history],
            }
          : a
      );

    if (user) setUserSessionAlerts(applyUpdate);
    else setBaseAlerts(applyUpdate);

    return {
      ok: true,
      msg:
        lang === 'mn'
          ? `${alertId} шалгалт хадгалагдлаа (${reviewedAt}).`
          : `Saved review for ${alertId} at ${reviewedAt}.`,
    };
  };

  const aiReports = useMemo<AiIncidentReport[]>(() => {
    const map = new Map<string, AiIncidentReport>();
    storedAiReports.forEach((s) => {
      map.set(s.alertId, {
        alert_id: s.alertId,
        title: s.title,
        event_label: s.eventLabel,
        ai_summary: s.aiSummary,
        why_flagged: s.whyFlagged,
        recommended_actions: s.recommendedActions,
        disclaimer: s.disclaimer,
        detection: {
          alert_id: s.alertId,
          camera_id: s.cameraId,
          camera_location: s.cameraLocation || undefined,
          date: s.date,
          time: s.time,
          anomaly_score: s.anomalyScore,
          risk_level: s.riskLevel,
          event_duration: s.eventDuration,
          status: s.status,
        },
        language: s.language,
        model: s.model,
        generated_at: s.generatedAt,
      });
    });
    sessionAiReports.forEach((r) => {
      const existing = map.get(r.alert_id);
      if (!existing || r.generated_at >= existing.generated_at) {
        map.set(r.alert_id, r);
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      b.generated_at.localeCompare(a.generated_at)
    );
  }, [storedAiReports, sessionAiReports]);

  const storedAiReportDocIdByAlertId = useMemo(() => {
    const map = new Map<string, string>();
    storedAiReports.forEach((s) => map.set(s.alertId, s.docId));
    return map;
  }, [storedAiReports]);

  const handleGenerateAiReport = async (alert: AlertItem) => {
    setGeneratingReportAlertId(alert.alert_id);
    setReportError(null);
    try {
      const generated = await generateAiIncidentReport(alert, lang);
      setSessionAiReports((prev) => [
        generated,
        ...prev.filter((r) => r.alert_id !== generated.alert_id),
      ]);
      if (user) {
        try {
          await saveAiReportInDb(user.uid, generated);
        } catch (dbErr) {
          console.error('Save AI report error:', dbErr);
          setReportError(
            lang === 'en'
              ? 'Report generated, but could not save to cloud storage.'
              : 'Тайлан үүссэн боловч Firestore-д хадгалж чадсангүй.'
          );
        }
      }
      setScrollIncidentReportId(generated.alert_id);
      showReportCreatedToast(generated);
    } catch (err) {
      setReportError(
        err instanceof Error
          ? err.message
          : lang === 'en'
            ? 'Failed to generate AI report.'
            : 'AI тайлан үүсгэхэд алдаа гарлаа.'
      );
    } finally {
      setGeneratingReportAlertId(null);
    }
  };

  const handleDeleteAiReport = async (alertId: string) => {
    setSessionAiReports((prev) => prev.filter((r) => r.alert_id !== alertId));
    setReportError(null);
    const docId = storedAiReportDocIdByAlertId.get(alertId);
    if (user && docId) {
      try {
        await deleteAiReportInDb(docId);
      } catch (err) {
        console.error('Delete AI report error:', err);
        setReportError(
          lang === 'en'
            ? 'Could not delete report from cloud storage.'
            : 'Тайланг Firestore-оос устгаж чадсангүй.'
        );
      }
    }
  };

  const openPhoneConnect = () => {
    setActivePopupAlertId(null);
    setPhonePairingNote(null);
    setOpenPhoneDialog(true);
  };

  const isAlertPopupOpen =
    Boolean(popupAlert) &&
    !openPhoneDialog &&
    !openRegisterDialog &&
    !openUploadDialog &&
    !openAuthDialog &&
    !pendingDeleteCam;

  const isAnyModalOpen =
    openPhoneDialog ||
    openRegisterDialog ||
    openUploadDialog ||
    openAuthDialog ||
    Boolean(pendingDeleteCam) ||
    isAlertPopupOpen;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.body.style.overflow = isAnyModalOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isAnyModalOpen]);

  return (
    <div className="min-h-screen flex flex-col bg-[#efece6] text-[#161616] dark:bg-[#040503] dark:text-[#efece6] transition-colors duration-300 relative">
      {/* ДЭЭД НАВИГАЦИЙН ХЭСЭГ */}
      <header
        className={`sticky top-0 z-50 border-b border-[#d7d3ca] dark:border-[#262523] bg-[#efece6]/92 dark:bg-[#040503]/92 backdrop-blur-xl transition-[filter,background-color,border-color] duration-200 ${
          isAnyModalOpen ? 'blur-[2px] pointer-events-none select-none' : ''
        }`}
      >
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12 h-[72px] flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setCurrentPage(user ? 'monitoring' : 'home')}
            className="text-base sm:text-lg font-bold tracking-[0.14em] uppercase text-[#161616] dark:text-[#efece6] whitespace-nowrap shrink-0 cursor-pointer"
          >
            SENTINEL AI
          </button>

          <nav
            aria-label={lang === 'mn' ? 'Үндсэн цэс' : 'Main navigation'}
            className="hidden lg:flex items-center gap-6 text-sm font-medium"
          >
            {visibleNavItems.map((item) => {
              const active =
                currentPage === item.key ||
                (item.key === 'monitoring' && currentPage === 'dashboard') ||
                (item.key === 'alerts' && currentPage === 'incident_details');
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setCurrentPage(item.key)}
                  className={`relative py-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-[#161616] dark:text-[#efece6]'
                      : 'text-[#65635e] hover:text-[#161616] dark:text-[#8e8c87] dark:hover:text-[#efece6]'
                  }`}
                >
                  <span>
                    {item.label}
                    {item.key === 'alerts' && pendingCount > 0 ? ` · ${pendingCount}` : ''}
                  </span>
                  {active && (
                    <motion.span
                      layoutId="navActiveUnderline"
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#161616] dark:bg-[#efece6]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleLang}
              aria-label={lang === 'mn' ? 'Switch to English' : 'Монгол хэл рүү шилжих'}
              className="inline-flex h-9 items-center justify-center rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#161616] hover:border-[#8e8c87] px-2.5 text-[11px] font-bold tracking-wider text-[#161616] dark:text-[#efece6] transition-colors shrink-0 cursor-pointer"
            >
              {lang === 'mn' ? 'EN' : 'MN'}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                lang === 'mn'
                  ? theme === 'dark'
                    ? 'Цайвар горим руу шилжих'
                    : 'Харанхуй горим руу шилжих'
                  : theme === 'dark'
                    ? 'Switch to light mode'
                    : 'Switch to dark mode'
              }
              aria-pressed={theme === 'dark'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#161616] hover:border-[#8e8c87] text-[#161616] dark:text-[#efece6] transition-colors shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-[#ebdb78]" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 text-[#161616]" aria-hidden="true" />
              )}
            </button>

            {user ? (
              <div className="flex items-center gap-1.5 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#161616] pl-2.5 pr-1.5 py-1 text-xs">
                <UserIcon className="w-3.5 h-3.5 text-[#237a4b] dark:text-[#5fb477] shrink-0" />
                <span className="hidden sm:inline font-medium text-[#161616] dark:text-[#efece6] max-w-[110px] truncate">
                  {user.displayName?.split(' ')[0] || user.email?.split('@')[0]}
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  aria-label={lang === 'mn' ? 'Гарах' : 'Sign Out'}
                  title={lang === 'mn' ? 'Гарах' : 'Sign Out'}
                  className="p-1 rounded-full text-[#65635e] dark:text-[#8e8c87] hover:text-[#ba3d2c] dark:hover:text-[#ed5145] cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => handleOpenAuth('login')}
                className="group inline-flex items-center gap-1.5 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#161616] hover:bg-[#ffffff] dark:hover:bg-[#1c1b19] hover:border-[#8e8c87] dark:hover:border-[#65635e] hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 px-3 sm:px-3.5 py-2 text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn
                  className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
                <span>{lang === 'mn' ? 'Нэвтрэх' : 'Sign In'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Гар утас ба таблет цэс */}
        <nav
          aria-label={lang === 'mn' ? 'Гар утас болон таблетын цэс' : 'Mobile and tablet navigation'}
          className="lg:hidden border-t border-[#e7e4de] dark:border-[#262523] bg-[#efece6]/96 dark:bg-[#040503]/96"
        >
          <div className="mx-auto max-w-[1280px] px-2 sm:px-6 h-12 flex items-center justify-around gap-1">
            {visibleNavItems.map((item) => {
              const active =
                currentPage === item.key ||
                (item.key === 'monitoring' && currentPage === 'dashboard') ||
                (item.key === 'alerts' && currentPage === 'incident_details');
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setCurrentPage(item.key)}
                  aria-label={item.label}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex items-center justify-center rounded-full px-3 py-1.5 sm:px-4 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'text-[#161616] dark:text-[#efece6] bg-[#ffffff] dark:bg-[#1c1b19] border border-[#d7d3ca] dark:border-[#3d3b38] shadow-xs'
                      : 'text-[#65635e] dark:text-[#8e8c87] hover:text-[#161616] dark:hover:text-[#efece6]'
                  }`}
                >
                  <span className="flex sm:hidden relative items-center justify-center w-5 h-5">
                    {item.icon}
                    {item.key === 'alerts' && pendingCount > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[#ed5145]" />
                    )}
                  </span>
                  <span className="hidden sm:inline-flex items-center whitespace-nowrap">
                    {item.label}
                    {item.key === 'alerts' && pendingCount > 0 ? ` · ${pendingCount}` : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>

        <motion.div
          aria-hidden="true"
          style={{ scaleX: scrollYProgress }}
          className="h-[1.5px] w-full origin-left bg-[#161616] dark:bg-[#a5efd9]/80"
        />
      </header>

      {/* ҮНДСЭН АГУУЛГА (Сонгосон хуудсаар солигдоно) */}
      <main
        className={`relative z-0 isolate flex-1 overflow-x-clip transition-[filter] duration-150 ${
          isAnyModalOpen ? 'blur-[2px] pointer-events-none select-none' : ''
        }`}
      >
        {!user && currentPage === 'home' && (
          <HomePage
            cameras={cameras}
            pendingCount={pendingCount}
            onlineCameraCount={onlineCameraCount}
            totalAlertsCount={alerts.length}
            isSignedIn={Boolean(user)}
            onNavigate={setCurrentPage}
            onSelectCameraAndOpen={(camId) => {
              setSelectedCameraId(camId);
              setCurrentPage('monitoring');
            }}
            onOpenPhoneDialog={openPhoneConnect}
            onOpenRegisterModal={() => {
              setActivePopupAlertId(null);
              setOpenRegisterDialog(true);
            }}
            onOpenAuthModal={() => handleOpenAuth('login')}
            onSimulateAndInspect={() => handleSimulateDetection('CAM-02', true)}
          />
        )}

        {isMonitoringView && (
          <MonitoringView
            user={user}
            cameras={cameras}
            registeredCount={registeredCameras.length}
            selectedCamera={selectedCamera}
            orderedAlerts={alerts}
            sortedByDateDesc={sortedByDateDesc}
            videoClips={videoClips}
            pendingCamIds={pendingCamIds}
            pendingCount={pendingCount}
            nowDisplay={nowDisplay}
            phoneLiveConnected={phoneLiveConnected}
            phoneLiveStream={phoneLiveStream}
            phoneLiveFrameUrl={phoneLiveFrameUrl}
            webcamConnected={webcamConnected}
            webcamStream={webcamStream}
            webcamError={webcamError}
            activeWebcamCameraId={effectiveWebcamCameraId}
            activeLiveCameraId={activeLiveCamera.connected ? activeLiveCamera.cameraId : null}
            liveAiEnabled={liveAiEnabled}
            liveAiScore={liveAiScore}
            liveAiStatus={liveAiStatus}
            liveAiRisk={liveAiRisk}
            liveAiThreshold={liveAiThreshold}
            livePoses={livePoses}
            liveFlaggedIds={liveFlaggedIds}
            livePersonAiMap={livePersonAiMap}
            onStartUsbCamera={(camId) => void startWebcamForCamera(camId)}
            onStopUsbCamera={stopWebcam}
            onToggleLiveAi={() => setLiveAiEnabled((prev) => !prev)}
            onChangeLiveAiThreshold={setLiveAiThreshold}
            onSelectCamera={setSelectedCameraId}
            onSimulateDetection={(camId, presetClipId) =>
              handleSimulateDetection(camId, false, presetClipId)
            }
            onOpenCameraLarge={(camId) => {
              setSelectedCameraId(camId);
              setCurrentPage('monitoring');
            }}
            onOpenIncident={handleOpenIncident}
            onOpenPhoneDialog={openPhoneConnect}
            onOpenRegisterDialog={() => setOpenRegisterDialog(true)}
            onOpenUploadDialog={() => setOpenUploadDialog(true)}
            onOpenAuth={() => handleOpenAuth('login')}
            onDeleteRegistered={(docId, camId, name) =>
              setPendingDeleteCam({ kind: 'registered', docId, cameraId: camId, name })
            }
          />
        )}

        {currentPage === 'alerts' && (
          <AlertManagementView
            alerts={alerts}
            cameras={cameras}
            aiReports={aiReports}
            generatingReportAlertId={generatingReportAlertId}
            reportError={reportError}
            onOpenUpload={() => setOpenUploadDialog(true)}
            onOpenIncident={handleOpenIncident}
            onSaveReview={handleSaveReview}
            onGenerateAndOpenReport={(target) => {
              const existing = aiReports.find((r) => r.alert_id === target.alert_id);
              handleOpenIncident(target.alert_id, target.camera_id);
              if (existing) {
                setScrollIncidentReportId(target.alert_id);
              } else {
                void handleGenerateAiReport(target);
              }
            }}
          />
        )}

        {currentPage === 'incident_details' && (
          <IncidentDetailsView
            activeAlert={activeAlert}
            sortedAlerts={sortedByDateDesc}
            videoClips={videoClips}
            loadingClipIds={loadingClipIds}
            scrubSec={scrubSec}
            isPlayingEvidence={isPlayingEvidence}
            onSelectAlert={(id) => {
              setSelectedAlertId(id);
              setReportError(null);
            }}
            onTogglePlay={() => setIsPlayingEvidence((p) => !p)}
            onResetPlay={() => {
              setIsPlayingEvidence(false);
              setScrubSec(0);
            }}
            onScrubChange={setScrubSec}
            onSaveReview={handleSaveReview}
            onOpenIncident={handleOpenIncident}
            onBackToAlerts={() => setCurrentPage('alerts')}
            onBackToMonitoring={() => setCurrentPage('monitoring')}
            onOpenUpload={() => setOpenUploadDialog(true)}
            aiReport={
              activeAlert
                ? aiReports.find((r) => r.alert_id === activeAlert.alert_id) ?? null
                : null
            }
            generatingReport={Boolean(
              activeAlert && generatingReportAlertId === activeAlert.alert_id
            )}
            reportError={reportError}
            onGenerateReport={(target) => void handleGenerateAiReport(target)}
            onDeleteReport={(id) => void handleDeleteAiReport(id)}
            scrollToReportAlertId={scrollIncidentReportId}
            onClearScrollToReport={() => setScrollIncidentReportId(null)}
          />
        )}

        {currentPage === 'reports' && (
          <section
            aria-label={lang === 'mn' ? 'Тайлан ба статистик' : 'Reports & Analytics'}
            className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12 py-8 space-y-5"
          >
            <header className="flex flex-wrap justify-between items-end gap-2 pb-4 border-b border-[#d7d3ca] dark:border-[#262523]">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#65635e] dark:text-[#8e8c87]">
                  {lang === 'mn' ? 'Статистик ба татаж авах' : 'Analytics & Exports'}
                </p>
                <h1 className="mt-1.5 text-2xl sm:text-3xl font-medium tracking-[-0.04em] text-[#161616] dark:text-[#efece6]">
                  {lang === 'mn' ? 'Тайлан ба статистик' : 'Reports & Analytics'}
                </h1>
              </div>
              <span className="text-xs text-[#65635e] dark:text-[#8e8c87]">
                {lang === 'mn'
                  ? 'Огнооны хүрээгээр шүүсэн нэгдсэн статистик, график болон CSV татаж авах'
                  : 'Filter incidents by date range, track trends, and export CSV logs'}
              </span>
            </header>
            <ReportsView
              alerts={!user ? [...alerts, ...demoReportAlerts] : alerts}
              aiReports={aiReports}
              generatingReportAlertId={generatingReportAlertId}
              reportError={reportError}
              onGenerateReport={(target) => void handleGenerateAiReport(target)}
              onDeleteReport={(id) => void handleDeleteAiReport(id)}
            />
          </section>
        )}

        {currentPage === 'settings' && (
          <SettingsView
            theme={theme}
            isSignedIn={Boolean(user)}
            cameras={cameras}
            activeWebcamCameraId={effectiveWebcamCameraId}
            liveAiThreshold={liveAiThreshold}
            settingsFeedback={settingsFeedback}
            onToggleTheme={toggleTheme}
            onChangeLiveAiThreshold={setLiveAiThreshold}
            onStartUsbCamera={(camId) => void startWebcamForCamera(camId)}
            onStopUsbCamera={stopWebcam}
            onResetDemo={() => {
              demoAutoTriggeredRef.current = false;
              setDemoCameras(structuredClone(INITIAL_CAMERAS).map(c => ({...c, motion_status: "Демо камер", timeline: []})));
              setBaseAlerts([]);
              setVideoClips({});
              setSelectedCameraId('CAM-01');
              setSelectedAlertId('INC-2026-114');
              setSeenPopupAlertIds([]);
              setActivePopupAlertId(null);
              setSettingsFeedback({
                ok: true,
                msg:
                  lang === 'mn'
                    ? 'Демо өгөгдөл анхны байдалд сэргээгдлээ.'
                    : 'Demo data has been reset.',
              });
            }}
            onOpenRegister={() => setOpenRegisterDialog(true)}
            onOpenPhoneDialog={openPhoneConnect}
            onUpdateCameraLocation={(cam, loc) => {
              if (cam.isRegistered && cam.docId) {
                void updateCameraInDb(cam.docId, cam.camera_id, {
                  location: loc,
                  sourceType: cam.sourceType,
                  streamUrl: cam.streamUrl,
                  resolution: cam.resolution,
                  fps: cam.fps,
                  status: cam.status,
                });
              } else {
                setDemoCameras((prev) =>
                  prev.map((c) =>
                    c.camera_id === cam.camera_id
                      ? { ...c, location: loc, name: `${c.camera_id} — ${loc || c.location}` }
                      : c
                  )
                );
              }
            }}
            onUpdateCameraStatus={(cam, nextStatus) => {
              if (cam.isRegistered && cam.docId) {
                void updateCameraInDb(cam.docId, cam.camera_id, {
                  location: cam.location,
                  sourceType: cam.sourceType,
                  streamUrl: cam.streamUrl,
                  resolution: cam.resolution,
                  fps: cam.fps,
                  status: nextStatus,
                });
              } else {
                setDemoCameras((prev) =>
                  prev.map((c) =>
                    c.camera_id === cam.camera_id
                      ? {
                          ...c,
                          status: nextStatus,
                          motion_status: nextStatus === 'Офлайн' ? 'Холболт тасарсан' : 'Хэвийн',
                        }
                      : c
                  )
                );
              }
            }}
            onRequestDeleteCamera={(kind, cameraId, docId, name) =>
              setPendingDeleteCam({ kind, cameraId, docId, name: name || cameraId })
            }
          />
        )}
      </main>

      {/* ХӨЛ ХЭСЭГ (FOOTER) */}
      <footer
        className={`border-t border-[#d7d3ca] dark:border-[#262523] bg-[#efece6] dark:bg-[#040503] pt-12 pb-12 transition-[filter,background-color] duration-200 ${
          isAnyModalOpen ? 'blur-[2px] pointer-events-none select-none' : ''
        }`}
      >
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
            <div className="md:col-span-6 space-y-2.5">
              <div className="text-base font-bold tracking-[0.14em] uppercase text-[#161616] dark:text-[#efece6]">
                SENTINEL AI
              </div>
              <p className="max-w-[44ch] text-xs leading-relaxed text-[#65635e] dark:text-[#8e8c87]">
                {lang === 'mn'
                  ? 'PoseLift өгөгдөлд суурилсан хүний хөдөлгөөний хэв маягт үндэслэн дэлгүүрийн хулгайн сэжигтэй үйлдлийг AI-аар урьдчилан таамаглах систем.'
                  : 'AI system for predicting suspicious retail shoplifting behavior based on PoseLift human movement patterns.'}
              </p>
            </div>

            <div className="md:col-span-3 space-y-2 text-xs">
              <p className="font-semibold text-[#161616] dark:text-[#efece6]">
                {lang === 'mn' ? 'Систем' : 'Workspace'}
              </p>
              <div className="flex flex-col gap-1.5 text-[#65635e] dark:text-[#8e8c87]">
                <button
                  type="button"
                  onClick={() => setCurrentPage('monitoring')}
                  className="text-left hover:text-[#161616] dark:hover:text-[#efece6] cursor-pointer"
                >
                  {lang === 'mn' ? 'Камерын хяналт' : 'Live Monitoring'}
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentPage('alerts')}
                  className="text-left hover:text-[#161616] dark:hover:text-[#efece6] cursor-pointer"
                >
                  {lang === 'mn' ? 'Анхааруулга' : 'Alerts'}
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentPage('incident_details')}
                  className="text-left hover:text-[#161616] dark:hover:text-[#efece6] cursor-pointer"
                >
                  {lang === 'mn' ? 'Үйл явдлын түүх' : 'Incident Log'}
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentPage('reports')}
                  className="text-left hover:text-[#161616] dark:hover:text-[#efece6] cursor-pointer"
                >
                  {lang === 'mn' ? 'Тайлан' : 'Reports'}
                </button>
              </div>
            </div>

            <div className="md:col-span-3 space-y-2 text-xs">
              <p className="font-semibold text-[#161616] dark:text-[#efece6]">
                {lang === 'mn' ? 'Платформ' : 'Tools'}
              </p>
              <div className="flex flex-col gap-1.5 text-[#65635e] dark:text-[#8e8c87]">
                {!user && (
                  <button
                    type="button"
                    onClick={() => setCurrentPage('home')}
                    className="text-left hover:text-[#161616] dark:hover:text-[#efece6] cursor-pointer"
                  >
                    {lang === 'mn' ? 'Нүүр хуудас' : 'Home'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpenUploadDialog(true)}
                  className="text-left hover:text-[#161616] dark:hover:text-[#efece6] cursor-pointer"
                >
                  {lang === 'mn' ? 'Бичлэг шалгах (ML)' : 'Analyze Video'}
                </button>
                {user && (
                  <>
                    <button
                      type="button"
                      onClick={() => setOpenRegisterDialog(true)}
                      className="text-left hover:text-[#161616] dark:hover:text-[#efece6] cursor-pointer"
                    >
                      {lang === 'mn' ? 'Камер бүртгэх' : 'Add Camera'}
                    </button>
                    <button
                      type="button"
                      onClick={openPhoneConnect}
                      className="text-left hover:text-[#161616] dark:hover:text-[#efece6] cursor-pointer"
                    >
                      {lang === 'mn' ? 'Утасны камер холбох' : 'Pair Phone Camera'}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setCurrentPage('settings')}
                  className="text-left hover:text-[#161616] dark:hover:text-[#efece6] cursor-pointer"
                >
                  {lang === 'mn' ? 'Тохиргоо' : 'Settings'}
                </button>
              </div>
            </div>
          </div>

          <div className="mt-10 pt-5 border-t border-[#d7d3ca] dark:border-[#262523] flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#65635e] dark:text-[#8e8c87]">
            <span>© 2026 SENTINEL AI</span>
            <p>{trDisclaimer(lang)}</p>
          </div>
        </div>
      </footer>

      {/* ДЭЛГЭЦИЙН ЦОНХНУУД (MODALS) */}
      <AuthModal
        open={openAuthDialog}
        initialMode={authModalMode}
        googleLoading={authLoading}
        onClose={() => setOpenAuthDialog(false)}
        onGoogleSignIn={handleGoogleSignIn}
        onContinueDemo={() => {
          if (currentPage === 'home') setCurrentPage('monitoring');
        }}
      />

      <CameraRegisterModal
        open={openRegisterDialog}
        user={user}
        suggestedCameraId={suggestedCameraId}
        onClose={() => setOpenRegisterDialog(false)}
        onOpenAuth={() => {
          setOpenRegisterDialog(false);
          handleOpenAuth('login');
        }}
        onRegisterCamera={handleRegisterCamera}
      />

      <VideoUploadModal
        open={openUploadDialog}
        cameras={cameras}
        existingAlertsCount={alerts.length}
        onClose={() => setOpenUploadDialog(false)}
        onAnalysisComplete={handleVideoAnalysisComplete}
        onReportGenerated={showReportCreatedToast}
      />

      <AlertPopupModal
        open={isAlertPopupOpen}
        alert={popupAlert}
        videoClip={popupAlert ? videoClips[popupAlert.video_clip_id] : undefined}
        isLoadingClip={Boolean(
          popupAlert &&
            (loadingClipIds[popupAlert.alert_id] || loadingClipIds[popupAlert.video_clip_id])
        )}
        scrubSec={popupScrubSec}
        playing={popupPlayClip}
        onTogglePlay={() => setPopupPlayClip((p) => !p)}
        onReset={() => {
          setPopupPlayClip(false);
          setPopupScrubSec(0);
        }}
        onScrubChange={setPopupScrubSec}
        onInspect={handleOpenIncident}
        onClose={() => {
          setActivePopupAlertId(null);
          setPopupPlayClip(false);
          setReportError(null);
        }}
        aiReport={
          popupAlert ? aiReports.find((r) => r.alert_id === popupAlert.alert_id) ?? null : null
        }
        generatingReport={Boolean(
          popupAlert && generatingReportAlertId === popupAlert.alert_id
        )}
        reportError={reportError}
        onGenerateReport={(target) => void handleGenerateAiReport(target)}
        onDeleteReport={(id) => void handleDeleteAiReport(id)}
      />

      <PhoneConnectModal
        open={openPhoneDialog}
        phoneLiveConnected={phoneLiveConnected}
        phoneDeviceName={phoneDeviceName}
        phonePairingCode={phonePairingCode}
        phoneQrUrl={phoneQrUrl}
        phonePublicOrigin={phonePublicOrigin}
        phoneLiveStream={phoneLiveStream}
        phoneLiveFrameUrl={phoneLiveFrameUrl}
        phonePairingNote={phonePairingNote}
        onPublicOriginChange={setPhonePublicOrigin}
        onGenerateCode={() => void generatePairingCode()}
        onCheckStatus={() => void checkPairingStatus()}
        onOpenMonitoring={() => {
          setSelectedCameraId('CAM-MOBILE');
          setOpenPhoneDialog(false);
          setCurrentPage('monitoring');
        }}
        onClose={() => setOpenPhoneDialog(false)}
      />

      <DeleteCameraModal
        cameraName={pendingDeleteCam?.name ?? null}
        deleting={deletingCam}
        onCancel={() => setPendingDeleteCam(null)}
        onConfirm={confirmDeleteCamera}
      />

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {reportToast && (
              <motion.div
                key={reportToast.id}
                role="status"
                aria-live="polite"
                initial={{ opacity: 0, y: -14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.97 }}
                transition={{ duration: 0.22 }}
                className="no-print fixed top-20 right-4 sm:right-6 z-[10050] flex items-center gap-3 rounded-[16px] border border-[#b7e1c8] dark:border-[#245238] bg-[#ffffff] dark:bg-[#111713] px-4 py-3 shadow-xl max-w-[calc(100vw-2rem)]"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e9f5ee] dark:bg-[#163021] text-[#237a4b] dark:text-[#5fb477]">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 pr-1">
                  <div className="text-xs font-semibold text-[#161616] dark:text-[#efece6]">
                    {reportToast.title}
                  </div>
                  <div className="font-mono-tabular text-[11px] text-[#65635e] dark:text-[#98a69d] truncate">
                    {reportToast.detail}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReportToast(null)}
                  aria-label={lang === 'en' ? 'Dismiss' : 'Хаах'}
                  className="p-1 rounded-full text-[#65635e] dark:text-[#8e8c87] hover:bg-[#f7f5f0] dark:hover:bg-[#1c231e] hover:text-[#161616] dark:hover:text-[#efece6] transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
