import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  Home,
  LogIn,
  LogOut,
  Moon,
  Plus,
  Settings,
  Smartphone,
  Sun,
  User as UserIcon,
  Video,
} from 'lucide-react';
import { motion, useScroll } from 'motion/react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  AlertItem,
  CameraItem,
  INITIAL_ALERTS,
  INITIAL_CAMERAS,
  INITIAL_VIDEO_CLIPS,
  PageKey,
  ReviewStatus,
  TimelineEvent,
  VideoClipItem,
  createSimulatedAlert,
  formatNowTimestamp,
} from './data/mockData';
import { LanguageProvider, trDisclaimer, useLang } from './lib/i18n';
import {
  auth,
  AuthActionResult,
  deleteCameraInDb,
  logOut,
  registerCameraInDb,
  RegisterCameraInput,
  SavedAlertReview,
  signInWithGoogleWithResult,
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
    structuredClone(INITIAL_CAMERAS)
  );
  const [registeredCameras, setRegisteredCameras] = useState<CameraItem[]>([]);
  const [baseAlerts, setBaseAlerts] = useState<AlertItem[]>(() => structuredClone(INITIAL_ALERTS));
  const [userSessionAlerts, setUserSessionAlerts] = useState<AlertItem[]>([]);
  const [savedReviews, setSavedReviews] = useState<SavedAlertReview[]>([]);
  const [videoClips, setVideoClips] = useState<Record<string, VideoClipItem>>(() =>
    structuredClone(INITIAL_VIDEO_CLIPS)
  );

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

  // 7. Тохиргооны хуудасны төлөв
  const [dataMode, setDataMode] = useState<'mock' | 'api'>('mock');
  const [apiBaseUrl, setApiBaseUrl] = useState<string>('https://localhost:8000');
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

  // Утасны шууд дүрснээс хөдөлгөөний хэвийн бус огцом өөрчлөлт илрүүлэх hook
  const {
    aiEnabled: liveAiEnabled,
    setAiEnabled: setLiveAiEnabled,
    threshold: liveAiThreshold,
    setThreshold: setLiveAiThreshold,
    liveScore: liveAiScore,
    liveRisk: liveAiRisk,
  } = useLiveCameraAnalyzer({
    phoneLiveConnected,
    phoneDeviceName,
    phoneLiveStream,
    phoneLiveFrameUrl,
    onAnomalyDetected: (newAlert, newClip) => {
      if (user) {
        setUserSessionAlerts((prev) => [newAlert, ...prev]);
        void upsertAlertReviewInDb(
          user.uid,
          newAlert,
          newAlert.review_status,
          newAlert.employee_notes,
          newAlert.timestamp
        ).catch((err) => console.error('Save live alert error:', err));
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
      setLivePhoneTimeline((prev) => [
        {
          time: newAlert.timestamp.slice(11),
          event: `${newAlert.movement_summary} (${newAlert.alert_id})`,
          score: newAlert.ml_score,
          risk: newAlert.risk_level,
        },
        ...prev.slice(0, 14),
      ]);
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
  });

  // Идэвхтэй камеруудын жагсаалт (+ холбогдсон утасны камер)
  const cameras = useMemo(() => {
    const base = user ? registeredCameras : demoCameras;
    if (!phoneLiveConnected) return base;

    const liveMobileCam: CameraItem = {
      camera_id: 'CAM-MOBILE',
      name: `CAM-MOBILE — ${phoneCamLabel.trim() || phoneDeviceName}`,
      location: phoneDeviceName || 'Утасны камер',
      status: 'Онлайн',
      motion_status: liveAiScore >= liveAiThreshold ? 'Анхааруулгатай' : 'Хэвийн',
      fps: 15,
      resolution: '640x360',
      last_frame_time: 'Шууд урсгал',
      sourceType: 'webrtc',
      isRegistered: false,
      timeline: [
        ...livePhoneTimeline,
        {
          time: formatNowTimestamp().slice(11),
          event: `${phoneDeviceName} төхөөрөмж QR холболтоор шууд дамжуулж эхэллээ`,
          score: 0.14,
          risk: 'Бага',
        },
      ],
    };
    return [liveMobileCam, ...base.filter((c) => c.camera_id !== 'CAM-MOBILE')];
  }, [
    user,
    registeredCameras,
    demoCameras,
    phoneLiveConnected,
    phoneCamLabel,
    phoneDeviceName,
    liveAiScore,
    liveAiThreshold,
    livePhoneTimeline,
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
          video_clip_id: '',
          ml_score: r.mlScore,
          logistic_regression_score: Number(Math.max(0.35, r.mlScore - 0.04).toFixed(2)),
          random_forest_score: Number(Math.min(0.98, r.mlScore + 0.03).toFixed(2)),
          risk_level: r.riskLevel,
          review_status: r.reviewStatus,
          is_new: r.reviewStatus === 'Шалгах шаардлагатай',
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

  const suggestedCameraId = useMemo(
    () => `CAM-${String(cameras.length + 1).padStart(2, '0')}`,
    [cameras.length]
  );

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
    return () => {
      unsubCams();
      unsubAlerts();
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

  const handleSimulateDetection = (camId: string, openIncidentDirectly = false) => {
    const cam = cameras.find((c) => c.camera_id === camId) ??
      cameras[0] ?? {
        camera_id: 'DEMO-01',
        name: 'DEMO-01 — Симуляци суваг',
        location: 'Симуляци',
        status: 'Онлайн' as const,
      };

    const { alert: newAlert, videoClip: newClip } = createSimulatedAlert(
      cam.camera_id,
      cam.location,
      alerts.length,
      cam.status,
      cam.name
    );

    if (user) {
      setUserSessionAlerts((prev) => [newAlert, ...prev]);
      void upsertAlertReviewInDb(
        user.uid,
        newAlert,
        newAlert.review_status,
        newAlert.employee_notes,
        newAlert.timestamp
      ).catch((err) => console.error('Save alert error:', err));
    } else {
      setBaseAlerts((prev) => [newAlert, ...prev]);
    }

    setVideoClips((prev) => ({ ...prev, [newClip.clip_id]: newClip }));
    setSelectedAlertId(newAlert.alert_id);
    setSeenPopupAlertIds((prev) =>
      prev.includes(newAlert.alert_id) ? prev : [...prev, newAlert.alert_id]
    );

    const hms = nowDisplay.slice(11);
    setDemoCameras((prev) =>
      prev.map((c) =>
        c.camera_id === cam.camera_id
          ? {
              ...c,
              motion_status: 'Анхааруулгатай',
              last_frame_time: nowDisplay,
              timeline: [
                {
                  time: hms,
                  event: `[Жишээ] ${newAlert.movement_summary} (${newAlert.alert_id})`,
                  score: newAlert.ml_score,
                  risk: newAlert.risk_level,
                },
                ...c.timeline,
              ],
            }
          : c
      )
    );

    if (openIncidentDirectly) {
      setScrubSec(newClip.event_offset_sec);
      setIsPlayingEvidence(false);
      setActivePopupAlertId(null);
      setCurrentPage('incident_details');
    } else {
      setPopupPlayClip(false);
      setPopupScrubSec(newClip.event_offset_sec);
      setActivePopupAlertId(newAlert.alert_id);
    }
  };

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

  const handleVideoAnalysisComplete = (newAlert: AlertItem, newClip: VideoClipItem) => {
    if (user) {
      setUserSessionAlerts((prev) => [newAlert, ...prev]);
      void upsertAlertReviewInDb(
        user.uid,
        newAlert,
        newAlert.review_status,
        newAlert.employee_notes,
        newAlert.timestamp
      ).catch((err) => console.error('Save uploaded alert error:', err));
    } else {
      setBaseAlerts((prev) => [newAlert, ...prev]);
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

    if (dataMode === 'api') {
      const clean = apiBaseUrl.trim().replace(/\/+$/, '');
      try {
        const resp = await fetch(`${clean}/api/alerts/${alertId}/review`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            review_status: status,
            employee_notes: notes,
            reviewed_by: user?.displayName || 'Ээлжийн менежер',
            reviewed_at: reviewedAt,
          }),
        });
        if (!resp.ok) {
          return {
            ok: false,
            msg:
              lang === 'mn'
                ? `POST /api/alerts/${alertId}/review HTTP алдаа: ${resp.status}`
                : `Failed to save review (HTTP ${resp.status})`,
          };
        }
      } catch {
        return {
          ok: false,
          msg:
            lang === 'mn'
              ? `Сервертэй холбогдож чадсангүй (${clean}).`
              : `Could not reach backend at ${clean}.`,
        };
      }
    }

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

  const handleCheckBackendHealth = async (urlToCheck: string) => {
    const clean = urlToCheck.trim().replace(/\/+$/, '');
    try {
      const resp = await fetch(`${clean}/api/statistics`);
      if (resp.ok) {
        setSettingsFeedback({
          ok: true,
          msg:
            lang === 'mn'
              ? `Серверийн холболт амжилттай (${resp.status})`
              : `Backend connected (${resp.status} OK)`,
        });
      } else {
        setSettingsFeedback({
          ok: false,
          msg:
            lang === 'mn'
              ? `HTTP алдаа буцаалаа: ${resp.status}`
              : `Backend returned HTTP ${resp.status}`,
        });
      }
    } catch {
      setSettingsFeedback({
        ok: false,
        msg:
          lang === 'mn'
            ? `Холбогдож чадсангүй: ${clean}/api/statistics хаяг дээр FastAPI сервер ажиллаагүй байна.`
            : `Connection failed: FastAPI server is unreachable at ${clean}/api/statistics.`,
      });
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

            {user && (
              <>
                <button
                  type="button"
                  onClick={openPhoneConnect}
                  aria-label={lang === 'mn' ? 'Утасны камер холбох' : 'Pair Phone Camera'}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#161616] hover:border-[#8e8c87] px-2.5 sm:px-3.5 py-2 text-xs font-semibold text-[#161616] dark:text-[#efece6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden md:inline">
                    {lang === 'mn' ? 'Утасны камер холбох' : 'Pair Phone Camera'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopupAlertId(null);
                    setOpenRegisterDialog(true);
                  }}
                  className="capital-glow-btn inline-flex cursor-pointer"
                >
                  <span className="capital-glow-ring" aria-hidden="true" />
                  <span className="capital-glow-inner bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] px-3 sm:px-4 py-2 text-xs font-semibold whitespace-nowrap">
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">
                      {lang === 'mn' ? 'Камер бүртгэх' : 'Add Camera'}
                    </span>
                  </span>
                </button>
              </>
            )}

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
            liveAiEnabled={liveAiEnabled}
            liveAiScore={liveAiScore}
            liveAiRisk={liveAiRisk}
            liveAiThreshold={liveAiThreshold}
            onToggleLiveAi={() => setLiveAiEnabled((prev) => !prev)}
            onChangeLiveAiThreshold={setLiveAiThreshold}
            onSelectCamera={setSelectedCameraId}
            onSimulateDetection={(camId) => handleSimulateDetection(camId)}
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
            onOpenUpload={() => setOpenUploadDialog(true)}
            onOpenIncident={handleOpenIncident}
            onSaveReview={handleSaveReview}
          />
        )}

        {currentPage === 'incident_details' && (
          <IncidentDetailsView
            activeAlert={activeAlert}
            sortedAlerts={sortedByDateDesc}
            videoClips={videoClips}
            scrubSec={scrubSec}
            isPlayingEvidence={isPlayingEvidence}
            onSelectAlert={setSelectedAlertId}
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
          />
        )}

        {currentPage === 'reports' && (
          <div className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12 py-8 space-y-5">
            <div className="flex flex-wrap justify-between items-end gap-2 pb-4 border-b border-[#d7d3ca] dark:border-[#262523]">
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#65635e] dark:text-[#8e8c87]">
                  {lang === 'mn' ? 'Статистик ба татаж авах' : 'Analytics & Exports'}
                </div>
                <h1 className="mt-1.5 text-2xl sm:text-3xl font-medium tracking-[-0.04em] text-[#161616] dark:text-[#efece6]">
                  {lang === 'mn' ? 'Тайлан ба статистик' : 'Reports & Analytics'}
                </h1>
              </div>
              <span className="text-xs text-[#65635e] dark:text-[#8e8c87]">
                {lang === 'mn'
                  ? 'Огнооны хүрээгээр шүүсэн нэгдсэн статистик, график болон CSV татаж авах'
                  : 'Filter incidents by date range, track trends, and export CSV logs'}
              </span>
            </div>
            <ReportsView alerts={alerts} />
          </div>
        )}

        {currentPage === 'settings' && (
          <SettingsView
            theme={theme}
            isSignedIn={Boolean(user)}
            dataMode={dataMode}
            apiBaseUrl={apiBaseUrl}
            cameras={cameras}
            settingsFeedback={settingsFeedback}
            onToggleTheme={toggleTheme}
            onSelectMockMode={() => {
              setDataMode('mock');
              setSettingsFeedback({
                ok: true,
                msg: lang === 'mn' ? 'Демо горим идэвхжлээ.' : 'Demo mode enabled.',
              });
            }}
            onSelectApiMode={() => setDataMode('api')}
            onApiBaseUrlChange={setApiBaseUrl}
            onCheckHealth={handleCheckBackendHealth}
            onResetDemo={() => {
              setDemoCameras(structuredClone(INITIAL_CAMERAS));
              setBaseAlerts(structuredClone(INITIAL_ALERTS));
              setVideoClips(structuredClone(INITIAL_VIDEO_CLIPS));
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
              <p className="max-w-[38ch] text-xs leading-relaxed text-[#65635e] dark:text-[#8e8c87]">
                {lang === 'mn'
                  ? 'PoseLift өгөгдөлд суурилсан хүний хөдөлгөөний хэв маягийн ухаалаг хяналтын систем.'
                  : 'AI-powered shoplifting detection and loss-prevention analytics built on PoseLift.'}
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
      />

      <AlertPopupModal
        open={isAlertPopupOpen}
        alert={popupAlert}
        videoClip={popupAlert ? videoClips[popupAlert.video_clip_id] : undefined}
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
        }}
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
    </div>
  );
}
