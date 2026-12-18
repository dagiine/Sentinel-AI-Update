import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  LogIn,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Smartphone,
} from 'lucide-react';
import {
  AnimatePresence,
  motion,
  useInView,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import { CameraItem, PageKey } from '../data/mockData';
import {
  Lang,
  trCameraStatus,
  trMotionStatus,
  trText,
  trWeekday,
  useLang,
} from '../lib/i18n';
import { SimulatedVideoCanvas } from './SimulatedVideoCanvas';

interface HomePageProps {
  cameras: CameraItem[];
  pendingCount: number;
  onlineCameraCount: number;
  totalAlertsCount: number;
  isSignedIn: boolean;
  onNavigate: (page: PageKey) => void;
  onSelectCameraAndOpen: (camId: string) => void;
  onOpenPhoneDialog: () => void;
  onOpenRegisterModal: () => void;
  onOpenAuthModal?: () => void;
  onSimulateAndInspect: () => void;
}

type ChapterKey = 'detect' | 'monitor' | 'review' | 'report';

interface ChapterItem {
  key: ChapterKey;
  index: string;
  title: string;
  headline: string;
  desc: string;
  footnote: string;
}

function getChapters(lang: Lang): ChapterItem[] {
  if (lang === 'en') {
    return [
      {
        key: 'detect',
        index: '01',
        title: 'Detect',
        headline: 'Catch shoplifting behavior with PoseLift pose tracking',
        desc:
          'Trained on the PoseLift retail dataset, our model tracks 2D and 3D body keypoints from standard CCTV and smartphone feeds—flagging concealment and shelf-sweep behaviors without storing facial biometrics.',
        footnote: '* Preliminary alerts based strictly on body-motion patterns',
      },
      {
        key: 'monitor',
        index: '02',
        title: 'Monitor',
        headline: 'Watch every store aisle from one live console',
        desc:
          'Sign in to connect IP/RTSP, USB, or smartphone cameras and monitor live video feeds, frame rates, and incident logs in real time.',
        footnote: '* AI detection runs concurrently across all active feeds',
      },
      {
        key: 'review',
        index: '03',
        title: 'Review',
        headline: 'Inspect 5 seconds before and after every alert',
        desc:
          'When suspicious activity is flagged, scrub through the 10-second pre- and post-event clip, add shift notes, and mark it as Confirmed or False Alert.',
        footnote: '* Staff make the final call based on video evidence',
      },
      {
        key: 'report',
        index: '04',
        title: 'Report',
        headline: 'Track loss-prevention trends at a glance',
        desc:
          'Filter high, medium, and low risk incidents by date range and export verified incident logs as CSV in one click.',
        footnote: '* Metrics update automatically from live shift reviews',
      },
    ];
  }

  return [
    {
      key: 'detect',
      index: '01',
      title: 'Илрүүл',
      headline: 'PoseLift загвараар биеийн цэгийн хөдөлгөөнийг танина',
      desc:
        'TeCSAR-UNCC PoseLift өгөгдлийн сан дээр сургасан загвар нь энгийн RGB болон утасны камераас хүний 2D/3D үе мөчний шилжилтийг ялгаж, хувь хүний дүрсийг хадгалахгүйгээр бодит хугацаанд эрсдэлийн оноо тооцоолно.',
      footnote: '* Зөвхөн хөдөлгөөний хэв маягт суурилсан урьдчилсан дохиолол',
    },
    {
      key: 'monitor',
      index: '02',
      title: 'Хяна',
      headline: 'Салбарын бүх камерыг нэг дэлгэцээс зэрэг хянана',
      desc:
        'Бүртгэлээрээ нэвтэрч RTSP, USB эсвэл утасны WebRTC сувгийг хадгалан бодит цагийн дүрс, кадрын хурд болон илрүүлэлтийн түүхийг тасралтгүй ажиглана.',
      footnote: '* Бүх суваг дээр AI хяналт зэрэг ажиллана',
    },
    {
      key: 'review',
      index: '03',
      title: 'Шалга',
      headline: 'Үйл явдлын өмнөх ба дараах бичлэгийг шууд шүүнэ',
      desc:
        'Сэжигтэй тохиолдол илрэх үед өмнөх 5-аас дараагийн 5 секундийн бичлэгийг гүйлгэж шалгаад «Баталгаажсан» эсвэл «Буруу анхааруулга» төлөвт шилжүүлэн тэмдэглэл хадгална.',
      footnote: '* Эцсийн шийдвэрийг ажилтан бичлэгт үндэслэн гаргана',
    },
    {
      key: 'report',
      index: '04',
      title: 'Тайлагна',
      headline: 'Өдрийн чиг хандлага ба эрсдэлийн тархалтыг харна',
      desc:
        'Өндөр, дунд, бага эрсдэлтэй тохиолдлууд болон баталгаажсан анхааруулгын статистикийг огноогоор шүүж, нэг товшилтоор CSV тайлан татаж авна.',
      footnote: '* Бүх тооцоолол бодит цагийн өгөгдлөөс шинэчлэгдэнэ',
    },
  ];
}

const WEEKLY_METRICS = [
  { day: 'Дав', total: 42, high: 22 },
  { day: 'Мяг', total: 58, high: 30 },
  { day: 'Лха', total: 49, high: 19 },
  { day: 'Пүр', total: 74, high: 38 },
  { day: 'Баа', total: 91, high: 46 },
  { day: 'Бям', total: 84, high: 41 },
  { day: 'Ням', total: 66, high: 28 },
];

const CAP_EASE = [0.22, 1, 0.36, 1] as const;
const RISE_EASE = [0.16, 1, 0.3, 1] as const;

interface MaskedRiseLineProps {
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  mode?: 'mount' | 'inView';
  className?: string;
}

const MaskedRiseLine: React.FC<MaskedRiseLineProps> = ({
  children,
  delay = 0,
  duration = 0.9,
  mode = 'inView',
  className = '',
}) => {
  const maskRef = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(maskRef, { once: true, amount: 'some' });
  const visible = mode === 'mount' ? true : inView;

  return (
    <span ref={maskRef} className={`block overflow-hidden pb-[0.14em] -mb-[0.14em] ${className}`}>
      <motion.span
        initial={{ y: '112%', opacity: 0.001 }}
        animate={visible ? { y: '0%', opacity: 1 } : { y: '112%', opacity: 0.001 }}
        transition={{ duration, delay, ease: RISE_EASE }}
        className="block will-change-transform"
      >
        {children}
      </motion.span>
    </span>
  );
};

export const HomePage: React.FC<HomePageProps> = ({
  cameras,
  pendingCount,
  onlineCameraCount,
  totalAlertsCount,
  isSignedIn,
  onNavigate,
  onSelectCameraAndOpen,
  onOpenPhoneDialog,
  onOpenRegisterModal,
  onOpenAuthModal,
  onSimulateAndInspect,
}) => {
  const { lang } = useLang();
  const chapters = useMemo(() => getChapters(lang), [lang]);
  const [activeChapter, setActiveChapter] = useState<ChapterKey>('detect');
  const [clipPlaying, setClipPlaying] = useState(true);
  const [clipSec, setClipSec] = useState(5.2);
  const [liveHeroScore, setLiveHeroScore] = useState(89);
  const [thresholdPct, setThresholdPct] = useState(72);
  const [spotlight, setSpotlight] = useState({ x: 50, y: 38 });
  const [latencyHovered, setLatencyHovered] = useState(false);

  const heroSectionRef = useRef<HTMLElement | null>(null);
  const heroFrameRef = useRef<HTMLDivElement | null>(null);
  const statementSectionRef = useRef<HTMLElement | null>(null);
  const chapterRefs = useRef<Record<ChapterKey, HTMLElement | null>>({
    detect: null,
    monitor: null,
    review: null,
    report: null,
  });

  // Hero mouse 3D tilt springs
  const rawMouseTiltX = useMotionValue(0);
  const rawMouseTiltY = useMotionValue(0);
  const mouseTiltX = useSpring(rawMouseTiltX, { stiffness: 150, damping: 22 });
  const mouseTiltY = useSpring(rawMouseTiltY, { stiffness: 150, damping: 22 });

  // Scroll-driven Hero heading zoom-down + lift + fade
  const { scrollYProgress: heroTextScroll } = useScroll({
    target: heroSectionRef,
    offset: ['start start', 'end start'],
  });
  const heroHeadingScale = useSpring(useTransform(heroTextScroll, [0, 0.55], [1, 0.72]), {
    stiffness: 170,
    damping: 26,
  });
  const heroHeadingY = useSpring(useTransform(heroTextScroll, [0, 0.6], [0, -72]), {
    stiffness: 170,
    damping: 26,
  });
  const heroHeadingOpacity = useTransform(heroTextScroll, [0, 0.45], [1, 0.12]);

  // Hero Computer Hardware Frame zoom-up & smooth settle on scroll
  const { scrollYProgress: heroFrameScroll } = useScroll({
    target: heroFrameRef,
    offset: ['start end', 'end start'],
  });
  const rawHeroScale = useTransform(heroFrameScroll, [0, 0.36, 0.88], [0.88, 1.02, 0.97]);
  const rawHeroScrollY = useTransform(heroFrameScroll, [0, 0.42], [44, 0]);

  const heroScale = useSpring(rawHeroScale, { stiffness: 165, damping: 26 });
  const heroScrollY = useSpring(rawHeroScrollY, { stiffness: 165, damping: 26 });

  // Statement band kinetic scroll scale
  const { scrollYProgress: statementScroll } = useScroll({
    target: statementSectionRef,
    offset: ['start end', 'end start'],
  });
  const statementScale = useSpring(useTransform(statementScroll, [0, 0.45, 0.9], [0.92, 1.03, 0.96]), {
    stiffness: 140,
    damping: 26,
  });

  // Deterministically track whichever story chapter is closest to viewport center
  useEffect(() => {
    let raf = 0;
    const syncActiveChapter = () => {
      raf = 0;
      const targetY = window.innerHeight * 0.44;
      let closestKey: ChapterKey = 'detect';
      let minDistance = Infinity;

      chapters.forEach((c) => {
        const el = chapterRefs.current[c.key];
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const center = rect.top + rect.height / 2;
        const dist = Math.abs(center - targetY);
        if (dist < minDistance) {
          minDistance = dist;
          closestKey = c.key;
        }
      });

      setActiveChapter((prev) => (prev === closestKey ? prev : closestKey));
    };

    const onScroll = () => {
      if (!raf) {
        raf = window.requestAnimationFrame(syncActiveChapter);
      }
    };

    syncActiveChapter();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [chapters]);

  // Subtle live AI confidence pulse in Hero stage
  useEffect(() => {
    const scores = [89, 92, 86, 91];
    let idx = 0;
    const id = window.setInterval(() => {
      idx = (idx + 1) % scores.length;
      setLiveHeroScore(scores[idx]);
    }, 2000);
    return () => clearInterval(id);
  }, []);

  // Auto-play real-time simulated clip when Chapter 03 is active
  useEffect(() => {
    if (activeChapter !== 'review' || !clipPlaying) return;
    const id = window.setInterval(() => {
      setClipSec((p) => (p >= 13.0 ? 0.0 : Number((p + 0.1).toFixed(1))));
    }, 100);
    return () => clearInterval(id);
  }, [activeChapter, clipPlaying]);

  const liveScore = useMemo(() => {
    const dist = Math.abs(clipSec - 6.5);
    return Math.max(26, Math.min(93, Math.round(89 - dist * 8.5)));
  }, [clipSec]);

  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    setSpotlight({ x: Math.round(nx * 100), y: Math.round(ny * 100) });
    rawMouseTiltY.set((nx - 0.5) * 6);
    rawMouseTiltX.set((0.5 - ny) * 5);
  };

  const handleStageMouseLeave = () => {
    rawMouseTiltX.set(0);
    rawMouseTiltY.set(0);
  };

  const scrollToChapter = (key: ChapterKey) => {
    setActiveChapter(key);
    const el = chapterRefs.current[key];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <div className="bg-[#efece6] text-[#161616] dark:bg-[#040503] dark:text-[#efece6] transition-colors duration-300">
      {/* 1. HERO SECTION (Light: #efece6 matching nav | Dark: #040503) */}
      <section
        ref={heroSectionRef}
        className="relative isolate overflow-hidden bg-[#efece6] text-[#161616] dark:bg-[#040503] dark:text-[#efece6] pt-16 pb-24 lg:pt-28 lg:pb-36"
      >
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12 text-center">
          <motion.div
            style={{
              scale: heroHeadingScale,
              y: heroHeadingY,
              opacity: heroHeadingOpacity,
            }}
            className="origin-center will-change-transform"
          >
            {/* Kinetic Headline: masked line rise on refresh + small -> full scale, shrinks on scroll */}
            <motion.h1
              key={`hero-heading-${lang}`}
              initial={{ scale: 0.82 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.96, delay: 0.04, ease: RISE_EASE }}
              className="mx-auto max-w-[24ch] origin-center will-change-transform text-[clamp(2.35rem,5.5vw,5.1rem)] font-medium tracking-[-0.035em] leading-[1.08] uppercase text-[#161616] dark:text-[#efece6] text-balance"
            >
              {lang === 'en' ? (
                <>
                  <MaskedRiseLine mode="mount" delay={0.05} duration={0.9}>
                    AI-DRIVEN SECURITY &amp;
                  </MaskedRiseLine>
                  <MaskedRiseLine mode="mount" delay={0.17} duration={0.92}>
                    BEHAVIOR ANALYSIS
                  </MaskedRiseLine>
                </>
              ) : (
                <>
                  <MaskedRiseLine mode="mount" delay={0.05} duration={0.9}>
                    ХИЙМЭЛ ОЮУНД СУУРИЛСАН
                  </MaskedRiseLine>
                  <MaskedRiseLine mode="mount" delay={0.17} duration={0.92}>
                    УХААЛАГ ХАМГААЛАЛТ
                  </MaskedRiseLine>
                </>
              )}
            </motion.h1>

            {/* Single Primary Hero CTA */}
            <motion.div
              key={`hero-cta-${lang}`}
              initial={{ opacity: 0, y: 34 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.82, delay: 0.34, ease: RISE_EASE }}
              className="mt-10 flex justify-center will-change-transform"
            >
              <button
                type="button"
                onClick={() => onNavigate('monitoring')}
                className="group capital-glow-btn cursor-pointer"
              >
                <span className="capital-glow-ring" aria-hidden="true" />
                <span className="capital-glow-inner bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] px-8 py-3.5 text-sm font-semibold transition-opacity duration-200 group-hover:opacity-95">
                  <span>
                    {lang === 'en'
                      ? isSignedIn
                        ? 'Open Live Monitor'
                        : 'Try Live Demo'
                      : isSignedIn
                        ? 'Шууд хяналт эхлүүлэх'
                        : 'Демо горим турших'}
                  </span>
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </span>
              </button>
            </motion.div>
          </motion.div>

          {/* Hero Computer / Laptop Hardware Mockup */}
          <div className="relative mx-auto mt-16 lg:mt-20 max-w-[1080px]">
            <motion.div
              aria-hidden="true"
              animate={{ rotate: 360 }}
              transition={{ duration: 30, repeat: Infinity, ease: 'linear' }}
              className="pointer-events-none absolute -inset-8 rounded-[48px] opacity-35 dark:opacity-25 blur-3xl"
              style={{
                background:
                  'conic-gradient(from 90deg, rgba(165,239,217,0.36), rgba(235,219,120,0.22), rgba(237,81,69,0.22), rgba(165,239,217,0.36))',
              }}
            />

            <motion.div
              ref={heroFrameRef}
              initial={{ opacity: 0, y: 40, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.85, delay: 0.28, ease: CAP_EASE }}
              style={{
                scale: heroScale,
                y: heroScrollY,
              }}
            >
              <motion.div
                style={{
                  rotateX: mouseTiltX,
                  rotateY: mouseTiltY,
                  transformPerspective: 1500,
                }}
                onMouseMove={handleStageMouseMove}
                onMouseLeave={handleStageMouseLeave}
                className="relative"
              >
                {/* Laptop / Desktop Lid Outer Aluminum Bezel */}
                <div className="rounded-t-[26px] sm:rounded-t-[32px] rounded-b-[14px] border border-[#3a3834] dark:border-[#363532] bg-gradient-to-b from-[#232220] to-[#151513] p-2.5 sm:p-4 shadow-[0_38px_90px_-20px_rgba(0,0,0,0.45)] dark:shadow-[0_42px_95px_-20px_rgba(0,0,0,0.92)]">
                  {/* Top Bezel Webcam Lens */}
                  <div className="mb-2 flex items-center justify-center">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full bg-[#2e2d2a] ring-1 ring-[#474540]"
                    />
                  </div>

                  {/* Inner Display Screen */}
                  <div className="relative rounded-[16px] sm:rounded-[20px] border border-[#2c2b28] bg-[#ffffff] dark:bg-[#111110] p-3 sm:p-4 text-left overflow-hidden">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 transition-opacity duration-300 opacity-75"
                      style={{
                        background: `radial-gradient(500px circle at ${spotlight.x}% ${spotlight.y}%, rgba(165, 239, 217, 0.13), transparent 70%)`,
                      }}
                    />

                    <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-[#e7e4de] dark:border-[#262523] px-2 pb-3 text-xs">
                      <div className="flex items-center gap-4">
                        <span className="font-semibold tracking-tight text-[#161616] dark:text-[#efece6]">
                          {lang === 'en' ? 'Live Camera Feeds' : 'Камерын хяналт'}
                        </span>
                        <span className="hidden sm:inline text-[#65635e] dark:text-[#8e8c87]">
                          {lang === 'en'
                            ? `${onlineCameraCount} of ${cameras.length} online`
                            : `${onlineCameraCount} / ${cameras.length} камер холбогдсон`}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={onSimulateAndInspect}
                        className="font-mono-tabular text-xs font-medium text-[#161616] dark:text-[#a5efd9] hover:underline cursor-pointer"
                      >
                        {lang === 'en' ? 'Analyze Video →' : 'Видео шинжлэх →'}
                      </button>
                    </div>

                    <div className="relative z-10 mt-3 grid grid-cols-1 gap-3 lg:grid-cols-12">
                      <figure className="relative aspect-video overflow-hidden rounded-[14px] bg-[#0d0e0c] lg:col-span-8">
                        <SimulatedVideoCanvas
                          cameraId="CAM-02"
                          poseliftClipId="03_0267"
                          mode="live"
                          isOnline
                          hasAlert
                          mlScore={liveHeroScore / 100}
                          className="h-full w-full"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/25"
                        />
                        <figcaption className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-[11px] font-mono-tabular text-[#efece6]">
                          <span>
                            {lang === 'en'
                              ? 'CAM-02 · Main Aisle · PoseLift Test (03_0267)'
                              : 'CAM-02 · Гол тавиур · PoseLift Test (03_0267)'}
                          </span>
                          <span className="text-[#ed5145]">
                            {lang === 'en' ? `Confidence: ${liveHeroScore}%` : `AI магадлал: ${liveHeroScore}%`}
                          </span>
                        </figcaption>
                      </figure>

                      <div className="flex flex-col justify-start gap-2.5 lg:col-span-4">
                        {cameras.slice(0, 4).map((cam, idx) => {
                          const isOnline = cam.status === 'Онлайн';
                          return (
                            <motion.button
                              key={cam.docId || `${cam.camera_id}-${idx}`}
                              type="button"
                              initial={{ opacity: 0, x: 18 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{ duration: 0.45, delay: 0.4 + idx * 0.06, ease: CAP_EASE }}
                              whileHover={{ x: 4, transition: { duration: 0.15 } }}
                              onClick={() => onSelectCameraAndOpen(cam.camera_id)}
                              className="flex flex-1 items-center justify-between rounded-[12px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] px-3.5 py-2.5 text-left hover:border-[#8e8c87] transition-colors cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#161616] dark:text-[#efece6] truncate">
                                  {trText(cam.name, lang)}
                                </div>
                                <div className="font-mono-tabular text-[11px] text-[#65635e] dark:text-[#8e8c87] mt-0.5">
                                  {cam.resolution} · {cam.fps} fps
                                </div>
                              </div>
                              <span
                                className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                                  !isOnline
                                    ? 'text-[#8e8c87]'
                                    : cam.motion_status === 'Анхааруулгатай'
                                      ? 'text-[#ba3d2c] dark:text-[#ed5145]'
                                      : 'text-[#237a4b] dark:text-[#5fb477]'
                                }`}
                              >
                                {trMotionStatus(cam.motion_status, lang)}
                              </span>
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Laptop Hinge & Aluminum Base Deck Lip */}
                <div
                  aria-hidden="true"
                  className="mx-auto -mt-px h-3.5 sm:h-4 w-[103%] -ml-[1.5%] rounded-b-[16px] border-x border-b border-[#46443f] bg-gradient-to-b from-[#34322f] via-[#22211f] to-[#141412] shadow-[0_18px_36px_-10px_rgba(0,0,0,0.45)] flex items-start justify-center"
                >
                  <span className="h-1.5 w-20 rounded-b-md bg-[#121210]/90 border-x border-b border-[#3a3834]/80" />
                </div>
              </motion.div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* 2. STICKY SCROLL STORYTELLING (Alternating Band -> Light: Black | Dark: #efece6) */}
      <section
        id="features"
        className="bg-[#0e0e0d] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] border-t border-[#262523] dark:border-[#d7d3ca] py-16 lg:py-24 transition-colors duration-300"
      >
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8 lg:px-12">
          {/* Quick Sticky Chapter Rail */}
          <nav
            aria-label={lang === 'en' ? 'System workflow stages' : 'Системийн үе шатууд'}
            className="sticky top-[72px] z-20 -mx-2 px-2 py-3 bg-[#0e0e0d]/92 dark:bg-[#efece6]/92 backdrop-blur-md border-b border-[#262523] dark:border-[#d7d3ca] flex flex-wrap items-center justify-between gap-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              {chapters.map((c) => {
                const active = c.key === activeChapter;
                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => scrollToChapter(c.key)}
                    className={`relative rounded-full px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'text-[#161616] dark:text-[#efece6]'
                        : 'border border-[#302f2f] dark:border-[#d7d3ca] text-[#bfbcb7] dark:text-[#5e5c57] hover:text-[#efece6] dark:hover:text-[#161616]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="capitalScrollChapterPill"
                        transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                        className="absolute inset-0 rounded-full bg-[#efece6] dark:bg-[#161616]"
                      />
                    )}
                    <span className="relative z-10">
                      <span className="font-mono-tabular mr-1.5 opacity-75">{c.index}</span>
                      {c.title}
                    </span>
                  </button>
                );
              })}
            </div>
            <span className="hidden sm:inline text-xs text-[#a6a39d] dark:text-[#65635e]">
              {lang === 'en'
                ? 'Scroll to walk through all 4 stages'
                : 'Доош гүйлгэж бүх 4 үе шатыг үзнэ үү'}
            </span>
          </nav>

          <div className="mt-10 grid grid-cols-1 items-start gap-12 lg:grid-cols-12">
            {/* Left Scrolling Narrative Beats */}
            <div className="lg:col-span-5 space-y-12 lg:space-y-32 lg:py-16">
              {chapters.map((c) => {
                const isActive = activeChapter === c.key;
                return (
                  <motion.article
                    key={c.key}
                    data-chapter={c.key}
                    ref={(el) => {
                      chapterRefs.current[c.key] = el;
                    }}
                    animate={{
                      opacity: isActive ? 1 : 0.34,
                      x: isActive ? 0 : -6,
                    }}
                    transition={{ duration: 0.35, ease: CAP_EASE }}
                    className="scroll-mt-40"
                  >
                    <div className="flex items-center justify-between border-b border-[#262523] dark:border-[#d7d3ca] pb-2.5">
                      <span className="font-mono-tabular text-xs font-semibold text-[#efece6] dark:text-[#161616]">
                        {c.index} · {c.title}
                      </span>
                    </div>

                    <h2 className="mt-6 text-[clamp(2.4rem,4.4vw,4.15rem)] font-medium tracking-[-0.045em] leading-[1.06] text-[#efece6] dark:text-[#161616]">
                      <MaskedRiseLine mode="inView" delay={0.04} duration={0.82}>
                        {c.title}
                      </MaskedRiseLine>
                    </h2>
                    <h3 className="mt-4 text-lg sm:text-xl font-medium tracking-[-0.02em] leading-snug text-[#efece6] dark:text-[#161616]">
                      <MaskedRiseLine mode="inView" delay={0.12} duration={0.82}>
                        {c.headline}
                      </MaskedRiseLine>
                    </h3>
                    <motion.p
                      initial={{ opacity: 0, y: 18 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 'some' }}
                      transition={{ duration: 0.72, delay: 0.18, ease: RISE_EASE }}
                      className="mt-3 text-sm sm:text-[15px] leading-[1.68] text-[#bfbcb7] dark:text-[#5e5c57]"
                    >
                      {c.desc}
                    </motion.p>
                    <p className="mt-4 text-xs text-[#8e8c87] dark:text-[#65635e]">{c.footnote}</p>
                  </motion.article>
                );
              })}
            </div>

            {/* Right Sticky Interactive Stage */}
            <aside className="lg:col-span-7 lg:sticky lg:top-[152px]">
              <div className="rounded-[26px] border border-[#2c2b28] dark:border-[#d7d3ca] bg-[#161616] dark:bg-[#ffffff] text-[#efece6] dark:text-[#161616] p-5 sm:p-6 shadow-[0_28px_70px_-26px_rgba(0,0,0,0.85)] dark:shadow-[0_24px_65px_-26px_rgba(0,0,0,0.16)] min-h-[420px] flex flex-col justify-between">
                <div className="flex items-center justify-between border-b border-[#262523] dark:border-[#e7e4de] pb-3 mb-4 text-xs">
                  <span className="font-mono-tabular font-semibold text-[#efece6] dark:text-[#161616]">
                    {chapters.find((item) => item.key === activeChapter)?.index} ·{' '}
                    {chapters.find((item) => item.key === activeChapter)?.title}
                  </span>
                  <span className="text-[#a6a39d] dark:text-[#65635e]">
                    {lang === 'en' ? 'Live Preview' : 'Интерактив урьдчилсан харагдац'}
                  </span>
                </div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeChapter}
                    initial={{ opacity: 0, y: 20, scale: 0.97, filter: 'blur(4px)' }}
                    animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, y: -16, scale: 0.97, filter: 'blur(4px)' }}
                    transition={{ duration: 0.34, ease: CAP_EASE }}
                    className="flex-1 flex flex-col justify-center"
                  >
                    {activeChapter === 'detect' && (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between text-xs text-[#a6a39d] dark:text-[#65635e]">
                          <span>
                            {lang === 'en'
                              ? 'PoseLift Tracking · INC-2026-114'
                              : 'PoseLift шинжилгээ · INC-2026-114'}
                          </span>
                          <span className="font-mono-tabular text-[#efece6] dark:text-[#161616]">
                            {lang === 'en' ? `Threshold: ${thresholdPct}%` : `Босго: ${thresholdPct}%`}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          {[
                            {
                              label: lang === 'en' ? 'Torso Pivot' : 'Их биеийн эргэлт',
                              val: lang === 'en' ? '3 turns' : '3 удаа',
                              note: lang === 'en' ? '~140° shift' : '~140° өөрчлөлт',
                            },
                            {
                              label: lang === 'en' ? 'Hand Reach' : 'Гарын шилжилт',
                              val: lang === 'en' ? '2.4s' : '2.4 сек',
                              note: lang === 'en' ? 'Sudden grab' : 'Огцом таталт',
                            },
                            {
                              label: lang === 'en' ? 'Alert State' : 'Анхааруулгын төлөв',
                              val:
                                lang === 'en'
                                  ? 89 >= thresholdPct
                                    ? 'Triggered'
                                    : 'Standby'
                                  : 89 >= thresholdPct
                                    ? 'Идэвхтэй'
                                    : 'Хүлээх',
                              note:
                                lang === 'en'
                                  ? `Confidence 89% ≥ ${thresholdPct}%`
                                  : `AI оноо 89% ≥ ${thresholdPct}%`,
                            },
                          ].map((m, idx) => (
                            <motion.div
                              key={m.label}
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.28, delay: idx * 0.05 }}
                              className="rounded-[16px] border border-[#2c2b28] dark:border-[#e7e4de] bg-[#0e0e0d] dark:bg-[#f7f5f0] p-4"
                            >
                              <div className="text-[11px] text-[#a6a39d] dark:text-[#65635e]">
                                {m.label}
                              </div>
                              <div className="font-mono-tabular mt-1.5 text-2xl font-semibold text-[#efece6] dark:text-[#161616]">
                                {m.val}
                              </div>
                              <div className="text-[11px] text-[#a6a39d] dark:text-[#65635e] mt-1">
                                {m.note}
                              </div>
                            </motion.div>
                          ))}
                        </div>
                        <div className="rounded-[16px] border border-[#2c2b28] dark:border-[#e7e4de] bg-[#0e0e0d] dark:bg-[#f7f5f0] p-4 space-y-3">
                          <div className="flex justify-between text-xs">
                            <span className="font-medium text-[#efece6] dark:text-[#161616]">
                              Logistic Regression
                            </span>
                            <span className="font-mono-tabular text-[#efece6] dark:text-[#161616]">
                              84%
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[#262523] dark:bg-[#e7e4de] overflow-hidden">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: '84%' }}
                              transition={{ duration: 0.7, ease: CAP_EASE }}
                              className="h-full bg-[#efece6] dark:bg-[#161616]"
                            />
                          </div>
                          <div className="flex justify-between text-xs pt-1">
                            <span className="font-medium text-[#efece6] dark:text-[#161616]">
                              Random Forest
                            </span>
                            <span className="font-mono-tabular text-[#ed5145] dark:text-[#ba3d2c]">
                              92%
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[#262523] dark:bg-[#e7e4de] overflow-hidden">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: '92%' }}
                              transition={{ duration: 0.85, ease: CAP_EASE }}
                              className="h-full bg-[#ed5145]"
                            />
                          </div>
                          <div className="pt-2 border-t border-[#262523] dark:border-[#e7e4de] flex items-center gap-3">
                            <span className="text-[11px] text-[#a6a39d] dark:text-[#65635e] whitespace-nowrap">
                              {lang === 'en' ? 'Alert threshold:' : 'Мэдрэх босго:'}
                            </span>
                            <input
                              type="range"
                              min={55}
                              max={95}
                              value={thresholdPct}
                              onChange={(e) => setThresholdPct(Number(e.target.value))}
                              aria-label={
                                lang === 'en'
                                  ? 'Adjust alert threshold'
                                  : 'Мэдрэх босго тохируулах'
                              }
                              className="flex-1 accent-[#efece6] dark:accent-[#161616] cursor-pointer"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {activeChapter === 'monitor' && (
                      <div className="space-y-3.5">
                        <div className="flex items-center justify-between text-xs text-[#a6a39d] dark:text-[#65635e]">
                          <span>
                            {lang === 'en'
                              ? `Store Camera Grid (${cameras.length} feeds)`
                              : `Шууд камерын сүлжээ (${cameras.length} суваг)`}
                          </span>
                          {isSignedIn && (
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={onOpenRegisterModal}
                                className="font-semibold text-[#a5efd9] dark:text-[#161616] hover:underline cursor-pointer"
                              >
                                {lang === 'en' ? '+ Add Camera' : '+ Камер бүртгэх'}
                              </button>
                              <button
                                type="button"
                                onClick={onOpenPhoneDialog}
                                className="font-semibold text-[#bfbcb7] dark:text-[#65635e] hover:underline cursor-pointer"
                              >
                                {lang === 'en' ? 'Pair Phone' : 'QR холболт'}
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          {cameras.slice(0, 4).map((cam, idx) => {
                            const isOnline = cam.status === 'Онлайн';
                            return (
                              <motion.button
                                key={cam.docId || `${cam.camera_id}-${idx}`}
                                type="button"
                                whileHover={{ y: -2 }}
                                onClick={() => onSelectCameraAndOpen(cam.camera_id)}
                                className="group rounded-[14px] border border-[#2c2b28] dark:border-[#e7e4de] bg-[#0d0e0c] overflow-hidden text-left hover:border-[#8e8c87] transition-colors cursor-pointer"
                              >
                                <div className="relative aspect-video w-full">
                                  <SimulatedVideoCanvas
                                    cameraId={cam.camera_id}
                                    mode="live"
                                    isOnline={isOnline}
                                    hasAlert={cam.motion_status === 'Анхааруулгатай'}
                                    className="h-full w-full"
                                  />
                                  <div
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent"
                                  />
                                  <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[10px] font-mono-tabular text-[#efece6]">
                                    <span className="truncate font-semibold">
                                      {cam.camera_id} · {trText(cam.location, lang)}
                                    </span>
                                    <span className={isOnline ? 'text-[#5fb477]' : 'text-[#ed5145]'}>
                                      {trCameraStatus(cam.status, lang)}
                                    </span>
                                  </div>
                                </div>
                              </motion.button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {activeChapter === 'review' && (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between text-xs text-[#a6a39d] dark:text-[#65635e]">
                          <span>
                            {lang === 'en'
                              ? 'Clip Playback · ±5s Incident Window'
                              : 'Бичлэг шалгах цонх · Өмнөх 5 – дараагийн 5 сек'}
                          </span>
                          <span className="font-mono-tabular text-[#efece6] dark:text-[#161616]">
                            {clipSec.toFixed(1)}
                            {lang === 'en' ? 's' : 'с'} / 13.0{lang === 'en' ? 's' : 'с'} · AI{' '}
                            {liveScore}%
                          </span>
                        </div>
                        <figure className="relative aspect-video overflow-hidden rounded-[16px] bg-[#0d0e0c]">
                          <SimulatedVideoCanvas
                            cameraId="CAM-02"
                            poseliftClipId="01_0242"
                            mode="clip"
                            isOnline
                            scrubSec={clipSec}
                            durationSec={13.0}
                            mlScore={0.89}
                            className="h-full w-full"
                          />
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#a5efd9]"
                            style={{ left: `${Math.min(96, Math.max(4, (clipSec / 13) * 100))}%` }}
                          />
                          <figcaption className="absolute bottom-3 left-3 right-3 flex justify-between text-[11px] font-mono-tabular text-[#efece6]">
                            <span>
                              {lang === 'en'
                                ? 'INC-2026-114 · PoseLift Test (01_0242)'
                                : 'INC-2026-114 · PoseLift Test (01_0242)'}
                            </span>
                            <span>
                              {clipSec < 5
                                ? lang === 'en'
                                  ? 'Before'
                                  : 'Өмнөх агшин'
                                : clipSec <= 8
                                  ? lang === 'en'
                                    ? 'Flagged moment'
                                    : 'Илрүүлэлтийн мөч'
                                  : lang === 'en'
                                    ? 'After'
                                    : 'Дараах агшин'}
                            </span>
                          </figcaption>
                        </figure>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => setClipPlaying((p) => !p)}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#efece6] text-[#161616] dark:bg-[#161616] dark:text-[#efece6] px-4 py-2 text-xs font-semibold cursor-pointer"
                          >
                            {clipPlaying ? (
                              <Pause className="h-3.5 w-3.5" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {lang === 'en'
                                ? clipPlaying
                                  ? 'Pause'
                                  : 'Play'
                                : clipPlaying
                                  ? 'Зогсоох'
                                  : 'Тоглуулах'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setClipPlaying(false);
                              setClipSec(0);
                            }}
                            className="inline-flex items-center gap-1 rounded-full border border-[#302f2f] dark:border-[#d7d3ca] px-3.5 py-2 text-xs font-medium text-[#efece6] dark:text-[#161616] cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>{lang === 'en' ? 'Back 5s' : 'Өмнөх 5 сек'}</span>
                          </button>
                          <input
                            type="range"
                            min={0}
                            max={13}
                            step={0.1}
                            value={clipSec}
                            onChange={(e) => setClipSec(Number(e.target.value))}
                            aria-label={lang === 'en' ? 'Scrub clip time' : 'Бичлэгийн цаг гүйлгэх'}
                            className="flex-1 min-w-[120px] accent-[#efece6] dark:accent-[#161616] cursor-pointer"
                          />
                        </div>
                      </div>
                    )}

                    {activeChapter === 'report' && (
                      <div className="space-y-4">
                        <div className="grid grid-cols-3 gap-3">
                          <div className="rounded-[14px] border border-[#2c2b28] dark:border-[#e7e4de] bg-[#0e0e0d] dark:bg-[#f7f5f0] p-3.5">
                            <div className="text-[11px] text-[#a6a39d] dark:text-[#65635e]">
                              {lang === 'en' ? 'Total Incidents' : 'Нийт тохиолдол'}
                            </div>
                            <div className="font-mono-tabular mt-1 text-2xl font-semibold text-[#efece6] dark:text-[#161616]">
                              {totalAlertsCount}
                            </div>
                          </div>
                          <div className="rounded-[14px] border border-[#2c2b28] dark:border-[#e7e4de] bg-[#0e0e0d] dark:bg-[#f7f5f0] p-3.5">
                            <div className="text-[11px] text-[#a6a39d] dark:text-[#65635e]">
                              {lang === 'en' ? 'Needs Review' : 'Шалгах'}
                            </div>
                            <div className="font-mono-tabular mt-1 text-2xl font-semibold text-[#ed5145] dark:text-[#ba3d2c]">
                              {pendingCount}
                            </div>
                          </div>
                          <div className="rounded-[14px] border border-[#2c2b28] dark:border-[#e7e4de] bg-[#0e0e0d] dark:bg-[#f7f5f0] p-3.5">
                            <div className="text-[11px] text-[#a6a39d] dark:text-[#65635e]">
                              {lang === 'en' ? 'Online Feeds' : 'Камер'}
                            </div>
                            <div className="font-mono-tabular mt-1 text-2xl font-semibold text-[#5fb477] dark:text-[#237a4b]">
                              {onlineCameraCount}
                            </div>
                          </div>
                        </div>

                        <div className="rounded-[16px] border border-[#2c2b28] dark:border-[#e7e4de] bg-[#0e0e0d] dark:bg-[#f7f5f0] p-4">
                          <div className="flex items-center justify-between text-xs mb-3">
                            <span className="font-semibold text-[#efece6] dark:text-[#161616]">
                              {lang === 'en'
                                ? '7-Day Incident Volume'
                                : '7 хоногийн илрүүлэлтийн хэмнэл'}
                            </span>
                            <span className="font-mono-tabular text-[11px] text-[#a6a39d] dark:text-[#65635e]">
                              {lang === 'en' ? 'Total / High Risk' : 'Нийт / Өндөр эрсдэл'}
                            </span>
                          </div>
                          <div className="h-28 flex items-end justify-between gap-2">
                            {WEEKLY_METRICS.map((d, idx) => (
                              <div key={d.day} className="flex-1 flex flex-col items-center gap-1.5">
                                <div className="w-full h-20 flex items-end justify-center gap-1">
                                  <motion.div
                                    initial={{ height: 0 }}
                                    animate={{ height: `${d.total}%` }}
                                    transition={{ duration: 0.55, delay: idx * 0.05, ease: CAP_EASE }}
                                    className="w-2.5 rounded-t bg-[#efece6] dark:bg-[#161616]"
                                  />
                                  <motion.div
                                    initial={{ height: 0 }}
                                    animate={{ height: `${d.high}%` }}
                                    transition={{ duration: 0.6, delay: idx * 0.05 + 0.08, ease: CAP_EASE }}
                                    className="w-2.5 rounded-t bg-[#ed5145]"
                                  />
                                </div>
                                <span className="text-[10px] font-mono-tabular text-[#a6a39d] dark:text-[#65635e]">
                                  {trWeekday(d.day, lang)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="rounded-[16px] border border-[#2c2b28] dark:border-[#e7e4de] bg-[#0e0e0d] dark:bg-[#f7f5f0] p-4 flex items-center justify-between gap-4">
                          <div>
                            <div className="text-sm font-semibold text-[#efece6] dark:text-[#161616]">
                              {lang === 'en'
                                ? 'CSV Exports & Daily Trends'
                                : 'CSV тайлан ба өдрийн график'}
                            </div>
                            <div className="text-xs text-[#a6a39d] dark:text-[#65635e] mt-0.5">
                              {lang === 'en'
                                ? 'Filter by date and download verified logs'
                                : 'Огноогоор шүүж, баталгаажсан түүхийг татах'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onNavigate('reports')}
                            className="rounded-full bg-[#efece6] text-[#161616] dark:bg-[#161616] dark:text-[#efece6] px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {lang === 'en' ? 'View Reports' : 'Тайлан нээх'}
                          </button>
                        </div>
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* 3. STATEMENT BAND (Alternating Band -> Light: #efece6 | Dark: #040503) */}
      <section
        ref={statementSectionRef}
        className="bg-[#efece6] text-[#161616] dark:bg-[#040503] dark:text-[#efece6] border-t border-[#d7d3ca] dark:border-[#262523] py-24 lg:py-32 transition-colors duration-300 overflow-hidden"
      >
        <div className="mx-auto max-w-[1100px] px-5 sm:px-8 text-center">
          <motion.div style={{ scale: statementScale }}>
            <h2 className="mx-auto max-w-[18ch] text-[clamp(2.2rem,4.9vw,4.6rem)] font-medium tracking-[-0.045em] leading-[1.08] text-balance">
              <MaskedRiseLine mode="inView" delay={0.05} duration={0.9} className="pb-[0.2em] -mb-[0.2em]">
                {'< '}
                <span
                  tabIndex={0}
                  onMouseEnter={() => setLatencyHovered(true)}
                  onMouseLeave={() => setLatencyHovered(false)}
                  onFocus={() => setLatencyHovered(true)}
                  onBlur={() => setLatencyHovered(false)}
                  aria-label={
                    lang === 'en' ? '500 milliseconds (0.5 seconds)' : '500 миллисекунд (0.5 секунд)'
                  }
                  className="relative inline-grid place-items-center cursor-help underline decoration-dotted decoration-current/45 underline-offset-[8px] focus:outline-none"
                >
                  <span
                    className={`col-start-1 row-start-1 transition-all duration-200 ${
                      latencyHovered
                        ? 'opacity-0 -translate-y-2 scale-95'
                        : 'opacity-100 translate-y-0 scale-100'
                    }`}
                  >
                    {lang === 'en' ? '500 ms' : '500 мс'}
                  </span>
                  <span
                    className={`col-start-1 row-start-1 transition-all duration-200 ${
                      latencyHovered
                        ? 'opacity-100 translate-y-0 scale-100'
                        : 'opacity-0 translate-y-2 scale-95'
                    }`}
                  >
                    {lang === 'en' ? '0.5 s' : '0.5 с'}
                  </span>
                </span>
                {lang === 'en'
                  ? ' latency across every motion frame'
                  : ' хурдаар бүх хөдөлгөөнийг шинжилнэ'}
              </MaskedRiseLine>
            </h2>
            <motion.p
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 0.8, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.82, delay: 0.16, ease: RISE_EASE }}
              className="mx-auto mt-5 max-w-[54ch] text-sm sm:text-lg leading-relaxed"
            >
              {lang === 'en'
                ? 'Detect shoplifting behavior from existing CCTV or smartphone cameras—no specialized hardware required.'
                : 'Тусгай мэдрэгч суурилуулахгүйгээр энгийн RGB болон утасны камераас сэжигтэй хэв маягийг ялгана.'}
            </motion.p>
          </motion.div>
        </div>
      </section>

      {/* 4. MULTI-DEVICE SHOWCASE: PHONE + TABLET + LAPTOP (Alternating Band -> Light: Black | Dark: #efece6) */}
      <section
        className="bg-[#0e0e0d] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] border-t border-[#262523] dark:border-[#d7d3ca] py-24 lg:py-32 transition-colors duration-300 overflow-hidden"
      >
        <div className="mx-auto max-w-[1340px] px-5 sm:px-8 lg:px-12">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-6 xl:gap-8">
            {/* Зүүн талын текст ба товч */}
            <div className="lg:col-span-4 space-y-5">
              {lang === 'en' ? (
                <h2 className="text-[clamp(2.2rem,4.1vw,3.7rem)] font-medium tracking-[-0.045em] leading-[1.04]">
                  <MaskedRiseLine mode="inView" delay={0.04} duration={0.86}>
                    SENTINEL AI
                  </MaskedRiseLine>
                  <MaskedRiseLine mode="inView" delay={0.14} duration={0.86}>
                    on every
                  </MaskedRiseLine>
                  <MaskedRiseLine mode="inView" delay={0.24} duration={0.86}>
                    screen
                  </MaskedRiseLine>
                </h2>
              ) : (
                <h2 className="text-[clamp(2.2rem,4.1vw,3.7rem)] font-medium tracking-[-0.045em] leading-[1.04]">
                  <MaskedRiseLine mode="inView" delay={0.04} duration={0.86}>
                    SENTINEL AI
                  </MaskedRiseLine>
                  <MaskedRiseLine mode="inView" delay={0.14} duration={0.86}>
                    хаана ч
                  </MaskedRiseLine>
                  <MaskedRiseLine mode="inView" delay={0.24} duration={0.86}>
                    тантай хамт
                  </MaskedRiseLine>
                </h2>
              )}
              <motion.p
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 0.8, y: 0 }}
                viewport={{ once: true, amount: 'some' }}
                transition={{ duration: 0.78, delay: 0.3, ease: RISE_EASE }}
                className="max-w-[34ch] text-sm sm:text-base leading-relaxed"
              >
                {lang === 'en'
                  ? 'Monitor live feeds, review flagged clips, and manage shifts right from your phone, tablet, or laptop.'
                  : 'Гар утас, таблет болон зөөврийн компьютер дээрээс шууд камер, анхааруулга болон бичлэг шалгалтаа удирдаарай.'}
              </motion.p>

              <div className="flex flex-wrap gap-3 pt-1">
                {isSignedIn ? (
                  <>
                    <button
                      type="button"
                      onClick={onOpenRegisterModal}
                      className="rounded-full bg-[#efece6] text-[#161616] dark:bg-[#161616] dark:text-[#efece6] hover:opacity-90 hover:-translate-y-0.5 transition-all px-5 py-2.5 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{lang === 'en' ? 'Add Camera' : 'Камер бүртгэх'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenPhoneDialog}
                      className="rounded-full border border-current/25 hover:border-current hover:-translate-y-0.5 transition-all px-5 py-2.5 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{lang === 'en' ? 'Pair Phone Camera' : 'Утасны камер холбох'}</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('monitoring')}
                    className="group rounded-full bg-[#efece6] text-[#161616] dark:bg-[#161616] dark:text-[#efece6] hover:opacity-95 hover:-translate-y-0.5 hover:shadow-lg transition-all duration-200 px-6 py-3 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <span>{lang === 'en' ? 'Try Live Demo' : 'Демо горим турших'}</span>
                    <ArrowRight
                      className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </button>
                )}
              </div>
            </div>

            {/* Баруун тал: Бодит хэмжээний харьцаатай Гар утас < Таблет < Зөөврийн компьютер */}
            <div className="lg:col-span-8 flex flex-col sm:flex-row items-center sm:items-end justify-center lg:justify-end gap-5 sm:gap-3 xl:gap-4">
              {/* 1. ГАР УТАС (Бодит хэмжээгээр хамгийн жижиг, нарийн босоо) */}
              <motion.div
                whileHover={{ y: -6 }}
                transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                className="w-[132px] sm:w-[98px] md:w-[108px] lg:w-[92px] xl:w-[112px] shrink-0 relative"
              >
                <span
                  aria-hidden="true"
                  className="absolute -left-[2px] top-10 h-4 w-[2px] rounded-l bg-[#46443f]"
                />
                <span
                  aria-hidden="true"
                  className="absolute -left-[2px] top-15 h-5 w-[2px] rounded-l bg-[#46443f]"
                />
                <span
                  aria-hidden="true"
                  className="absolute -right-[2px] top-12 h-6 w-[2px] rounded-r bg-[#46443f]"
                />

                <div className="rounded-[22px] border border-[#3a3834] dark:border-[#3d3b38] bg-gradient-to-b from-[#292825] via-[#171715] to-[#0f0f0d] p-1 shadow-[0_24px_50px_-16px_rgba(0,0,0,0.72)] dark:shadow-[0_18px_40px_-16px_rgba(0,0,0,0.28)]">
                  <div className="rounded-[17px] border border-[#2c2b28] dark:border-[#d7d3ca] bg-[#111110] dark:bg-[#ffffff] text-[#efece6] dark:text-[#161616] p-2 h-[212px] sm:h-[172px] md:h-[188px] lg:h-[164px] xl:h-[198px] flex flex-col justify-between overflow-hidden">
                    <div className="flex items-center justify-between px-0.5 text-[7px] font-mono-tabular opacity-80">
                      <time>14:22</time>
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-8 rounded-full bg-[#040503] dark:bg-[#161616] flex items-center justify-end px-0.5"
                      >
                        <span className="h-1 w-1 rounded-full bg-[#2b3b34] ring-1 ring-[#4f6d61]" />
                      </span>
                      <span>5G</span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[7.5px]">
                        <span className="font-semibold tracking-wider uppercase opacity-70 truncate">
                          {lang === 'en' ? 'Alert' : 'Мэдэгдэл'}
                        </span>
                        <span className="font-mono-tabular font-semibold text-[#ed5145] dark:text-[#ba3d2c]">
                          89%
                        </span>
                      </div>

                      <figure className="relative aspect-[16/10] overflow-hidden rounded-[7px] bg-[#0d0e0c] border border-current/15">
                        <SimulatedVideoCanvas
                          cameraId="CAM-02"
                          mode="live"
                          isOnline
                          hasAlert
                          mlScore={0.89}
                          className="h-full w-full"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20"
                        />
                        <figcaption className="absolute bottom-0.5 left-1 right-1 flex items-center justify-between text-[7px] font-mono-tabular text-[#efece6]">
                          <span>CAM-02</span>
                          <span className="text-[#ed5145]">
                            {lang === 'en' ? 'High' : 'Өндөр'}
                          </span>
                        </figcaption>
                      </figure>

                      <div>
                        <div className="text-[8.5px] font-semibold truncate">
                          {lang === 'en' ? 'Main Aisle' : 'Гол тавиур'}
                        </div>
                        <p className="mt-0.5 text-[7.5px] opacity-75 leading-tight line-clamp-2">
                          {lang === 'en'
                            ? 'Sudden grab.'
                            : 'Гарын огцом хөдөлгөөн.'}
                        </p>
                      </div>
                    </div>

                    <div
                      aria-hidden="true"
                      className="mx-auto h-0.5 w-9 rounded-full bg-current/25"
                    />
                  </div>
                </div>
              </motion.div>

              {/* 2. ТАБЛЕТ (Бодит хэмжээгээр дунд зэрэг — гар утаснаас том, зөөврийн компьютераас жижиг) */}
              <motion.div
                whileHover={{ y: -6 }}
                transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                className="w-[228px] sm:w-[178px] md:w-[196px] lg:w-[164px] xl:w-[206px] shrink-0"
              >
                <div className="rounded-[18px] border border-[#3a3834] dark:border-[#3d3b38] bg-gradient-to-b from-[#272623] to-[#141412] p-1.5 shadow-[0_26px_55px_-18px_rgba(0,0,0,0.72)] dark:shadow-[0_20px_46px_-18px_rgba(0,0,0,0.28)]">
                  <div className="mb-1 flex items-center justify-center">
                    <span
                      aria-hidden="true"
                      className="h-1 w-1 rounded-full bg-[#363532] ring-1 ring-[#4b4944]"
                    />
                  </div>

                  <div className="rounded-[12px] border border-[#2c2b28] dark:border-[#d7d3ca] bg-[#111110] dark:bg-[#ffffff] text-[#efece6] dark:text-[#161616] p-2.5 h-[242px] sm:h-[218px] md:h-[238px] lg:h-[208px] xl:h-[252px] flex flex-col justify-between gap-2 overflow-hidden">
                    <div className="flex items-center justify-between gap-1 border-b border-current/15 pb-1.5 text-[9px]">
                      <span className="font-semibold truncate">
                        {lang === 'en' ? 'Shift Review' : 'Менежерийн хяналт'}
                      </span>
                      <span className="rounded border border-[#7a2e2b] bg-[#3a1615] text-[#f89b94] dark:border-[#f5c2c0] dark:bg-[#fdecec] dark:text-[#b42318] px-1.5 py-0.5 text-[7.5px] font-semibold whitespace-nowrap shrink-0">
                        {lang === 'en' ? 'Review' : 'Шалгах'}
                      </span>
                    </div>

                    <div className="rounded-[9px] border border-current/15 bg-[#0a0b09] dark:bg-[#f7f5f0] p-2 space-y-1.5">
                      <div className="flex items-center justify-between text-[8.5px] font-mono-tabular">
                        <span className="opacity-80">INC-2026-114</span>
                        <span className="text-[#ed5145] dark:text-[#ba3d2c] font-semibold">
                          06.5s / 13s
                        </span>
                      </div>
                      <div className="relative h-1.5 rounded-full bg-current/15 overflow-hidden">
                        <div className="absolute inset-y-0 left-[38%] w-[24%] bg-[#ed5145]/45" />
                        <div className="h-full w-1/2 rounded-full bg-[#a5efd9] dark:bg-[#161616]" />
                      </div>
                    </div>

                    <div className="space-y-1.5 text-[9px]">
                      <div className="flex items-center gap-1.5">
                        <Check className="h-3 w-3 text-[#5fb477] shrink-0" aria-hidden="true" />
                        <span className="truncate">
                          {lang === 'en'
                            ? '±5s clip & staff notes'
                            : 'Өмнөх 5 – дараах 5с бичлэг'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Check className="h-3 w-3 text-[#5fb477] shrink-0" aria-hidden="true" />
                        <span className="truncate">
                          {lang === 'en' ? 'Exportable CSV log' : 'Баталгаажсан CSV тайлан'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between rounded-[8px] border border-current/10 bg-current/[0.04] px-2 py-1.5 text-[8.5px]">
                        <span className="opacity-75 truncate">
                          {lang === 'en' ? 'Confidence' : 'AI оноо'}
                        </span>
                        <span className="font-mono-tabular font-semibold text-[#ed5145] dark:text-[#ba3d2c]">
                          89%
                        </span>
                      </div>
                    </div>

                    <div
                      aria-hidden="true"
                      className="mx-auto h-0.5 w-12 rounded-full bg-current/20"
                    />
                  </div>
                </div>
              </motion.div>

              {/* 3. ЗӨӨВРИЙН КОМПЬЮТЕР (Бодит хэмжээгээр хамгийн том, өргөн 16:10 дэлгэц + суурь) */}
              <motion.div
                whileHover={{ y: -6 }}
                transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                className="w-full max-w-[360px] sm:flex-1 sm:max-w-[390px] lg:max-w-[475px]"
              >
                <div className="rounded-t-[15px] rounded-b-[4px] border border-[#3a3834] dark:border-[#3d3b38] bg-gradient-to-b from-[#252421] to-[#141412] p-1.5 sm:p-2 shadow-[0_30px_65px_-18px_rgba(0,0,0,0.75)] dark:shadow-[0_24px_55px_-18px_rgba(0,0,0,0.28)]">
                  <div className="mb-1 flex items-center justify-center">
                    <span
                      aria-hidden="true"
                      className="h-1 w-1 rounded-full bg-[#363532] ring-1 ring-[#4b4944]"
                    />
                  </div>

                  <div className="rounded-[10px] border border-[#2c2b28] dark:border-[#d7d3ca] bg-[#111110] dark:bg-[#ffffff] text-[#efece6] dark:text-[#161616] p-3 h-[218px] sm:h-[234px] md:h-[258px] lg:h-[228px] xl:h-[276px] flex flex-col justify-between gap-2.5 overflow-hidden">
                    <div className="flex items-center justify-between border-b border-current/15 pb-1.5 text-[9.5px]">
                      <span className="font-bold tracking-wider uppercase truncate">SENTINEL AI</span>
                      <span className="font-mono-tabular text-[#5fb477] dark:text-[#237a4b] font-semibold whitespace-nowrap">
                        {onlineCameraCount}/{cameras.length}{' '}
                        {lang === 'en' ? 'Online' : 'Холбогдсон'}
                      </span>
                    </div>

                    <div className="grid grid-cols-12 gap-2.5 flex-1 min-h-0">
                      <div className="col-span-7 relative rounded-[9px] overflow-hidden bg-[#0d0e0c] border border-current/15">
                        <SimulatedVideoCanvas
                          cameraId="CAM-02"
                          mode="live"
                          isOnline
                          hasAlert
                          mlScore={liveHeroScore / 100}
                          className="h-full w-full"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20"
                        />
                        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between text-[8.5px] font-mono-tabular text-[#efece6]">
                          <span>CAM-02</span>
                          <span className="text-[#ed5145]">AI {liveHeroScore}%</span>
                        </div>
                      </div>

                      <div className="col-span-5 flex flex-col justify-between gap-2">
                        <div className="rounded-[9px] border border-[#7a2e2b] bg-[#2a1413] dark:border-[#f5c2c0] dark:bg-[#fef3f2] p-2.5 space-y-1">
                          <div className="flex items-center justify-between text-[8.5px]">
                            <span className="font-mono-tabular font-semibold truncate">INC-114</span>
                            <span className="text-[#f89b94] dark:text-[#b42318] font-semibold">
                              {lang === 'en' ? 'High' : 'Өндөр'}
                            </span>
                          </div>
                          <div className="text-[9px] font-medium leading-tight truncate">
                            {lang === 'en' ? 'Needs Review' : 'Шалгах шаардлагатай'}
                          </div>
                          <div className="text-[8px] font-mono-tabular opacity-75">
                            {lang === 'en' ? 'Confidence 89%' : 'AI оноо 89%'}
                          </div>
                        </div>

                        <div className="rounded-[9px] border border-current/15 bg-[#0a0b09] dark:bg-[#f7f5f0] p-2 text-[8.5px] space-y-0.5">
                          <div className="flex justify-between font-semibold">
                            <span>CAM-01</span>
                            <span className="text-[#5fb477] dark:text-[#237a4b]">
                              {lang === 'en' ? 'Normal' : 'Хэвийн'}
                            </span>
                          </div>
                          <div className="opacity-65 font-mono-tabular truncate">
                            1080p · 30 fps
                          </div>
                        </div>

                        <div className="rounded-[9px] border border-current/15 bg-[#0a0b09] dark:bg-[#f7f5f0] p-2 text-[8.5px] space-y-0.5">
                          <div className="flex justify-between font-semibold">
                            <span>CAM-03</span>
                            <span className="text-[#5fb477] dark:text-[#237a4b]">
                              {lang === 'en' ? 'Normal' : 'Хэвийн'}
                            </span>
                          </div>
                          <div className="opacity-65 font-mono-tabular truncate">
                            720p · 25 fps
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div
                  aria-hidden="true"
                  className="mx-auto -mt-px h-3.5 w-[106%] -ml-[3%] rounded-b-[14px] border-x border-b border-[#46443f] bg-gradient-to-b from-[#393733] via-[#252421] to-[#151412] shadow-[0_14px_28px_-10px_rgba(0,0,0,0.55)] flex flex-col items-center justify-between pb-1"
                >
                  <span className="h-1 w-14 rounded-b bg-[#121210]/95 border-x border-b border-[#3a3834]/80" />
                  <span className="h-[1.5px] w-1/3 rounded-full bg-[#4a4843]/45" />
                </div>
              </motion.div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. MINIMALIST FINAL CTA (Alternating Band -> Light: #efece6 | Dark: #040503) */}
      <section className="bg-[#efece6] text-[#161616] dark:bg-[#040503] dark:text-[#efece6] border-t border-[#d7d3ca] dark:border-[#262523] py-20 lg:py-28 text-center transition-colors duration-300">
        <div className="mx-auto max-w-[880px] px-5 sm:px-8">
          <h2 className="text-[clamp(2rem,4.2vw,3.5rem)] font-medium tracking-[-0.045em] leading-[1.1] text-[#161616] dark:text-[#efece6] text-balance">
            <MaskedRiseLine mode="inView" delay={0.04} duration={0.9}>
              {lang === 'en' ? 'Start smarter loss prevention today.' : 'Ухаалаг хяналтыг өнөөдөр эхлүүл.'}
            </MaskedRiseLine>
          </h2>
          <motion.div
            initial={{ opacity: 0, y: 26 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 'some' }}
            transition={{ duration: 0.78, delay: 0.16, ease: RISE_EASE }}
            className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-4"
          >
            <button
              type="button"
              onClick={() => onNavigate('monitoring')}
              className="group capital-glow-btn w-full sm:w-[240px] cursor-pointer"
            >
              <span className="capital-glow-ring" aria-hidden="true" />
              <span className="capital-glow-inner bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] px-6 py-4 text-sm font-semibold transition-opacity duration-200 group-hover:opacity-95">
                <span>
                  {lang === 'en'
                    ? isSignedIn
                      ? 'Open Dashboard'
                      : 'Try Live Demo'
                    : isSignedIn
                      ? 'Хяналт нээх'
                      : 'Демо горим турших'}
                </span>
                <ArrowRight
                  className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </span>
            </button>
            {!isSignedIn && onOpenAuthModal && (
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="group w-full sm:w-[240px] inline-flex items-center justify-center gap-2 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#161616] hover:bg-[#ffffff] dark:hover:bg-[#1c1b19] hover:border-[#8e8c87] dark:hover:border-[#65635e] hover:-translate-y-0.5 hover:scale-[1.025] hover:shadow-[0_14px_30px_-10px_rgba(22,22,22,0.22)] dark:hover:shadow-[0_14px_30px_-10px_rgba(239,236,230,0.16)] active:scale-[0.985] px-6 py-4 text-sm font-semibold text-[#161616] dark:text-[#efece6] transition-all duration-200 cursor-pointer"
              >
                <LogIn
                  className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
                <span>{lang === 'en' ? 'Sign In' : 'Нэвтрэх'}</span>
              </button>
            )}
          </motion.div>
        </div>
      </section>
    </div>
  );
};
