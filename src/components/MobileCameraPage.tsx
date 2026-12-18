import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  Camera,
  CheckCircle2,
  Home,
  Moon,
  RefreshCw,
  Settings,
  Smartphone,
  Square,
  Sun,
  Video,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useLang } from '../lib/i18n';
import { getSignalHttpUrl, getSignalWsUrl } from '../lib/signalUrl';

interface MobileCameraPageProps {
  initialCode?: string;
}

export const MobileCameraPage: React.FC<MobileCameraPageProps> = ({ initialCode = '' }) => {
  const { lang, toggleLang } = useLang();
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    }
    return 'dark';
  });

  const navLinks = useMemo(
    () => [
      {
        key: 'home',
        label: lang === 'en' ? 'Home' : 'Нүүр',
        href: '/?page=home',
        icon: <Home className="w-5 h-5" />,
      },
      {
        key: 'monitoring',
        label: lang === 'en' ? 'Monitor' : 'Хяналт',
        href: '/?page=monitoring',
        icon: <Video className="w-5 h-5" />,
      },
      {
        key: 'alerts',
        label: lang === 'en' ? 'Alerts' : 'Анхааруулга',
        href: '/?page=alerts',
        icon: <Bell className="w-5 h-5" />,
      },
      {
        key: 'reports',
        label: lang === 'en' ? 'Reports' : 'Тайлан',
        href: '/?page=reports',
        icon: <BarChart3 className="w-5 h-5" />,
      },
      {
        key: 'settings',
        label: lang === 'en' ? 'Settings' : 'Тохиргоо',
        href: '/?page=settings',
        icon: <Settings className="w-5 h-5" />,
      },
    ],
    [lang]
  );

  const [code, setCode] = useState(() => initialCode.replace(/\D/g, '').slice(0, 6));
  const [deviceName, setDeviceName] = useState(() =>
    lang === 'en' ? 'Phone Camera' : 'Утасны камер'
  );
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [streaming, setStreaming] = useState(false);
  const [validatingCode, setValidatingCode] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [peerState, setPeerState] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [framesSent, setFramesSent] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const timerRef = useRef<number | null>(null);

  // Вебтэй ижил Dark / Light горим хадгалах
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

  const cleanupBroadcast = useCallback(
    (notifyStop = true) => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (pcRef.current) {
        try {
          pcRef.current.close();
        } catch {
          // Ignore close errors
        }
        pcRef.current = null;
      }
      if (wsRef.current) {
        if (notifyStop && wsRef.current.readyState === WebSocket.OPEN) {
          try {
            wsRef.current.send(JSON.stringify({ type: 'phone:stop', code }));
          } catch {
            // Ignore send errors
          }
        }
        try {
          wsRef.current.close();
        } catch {
          // Ignore close errors
        }
        wsRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      setStreaming(false);
      setWsConnected(false);
      setPeerState('idle');
    },
    [code]
  );

  useEffect(() => {
    return () => {
      cleanupBroadcast(true);
    };
  }, [cleanupBroadcast]);

  const createAndSendOffer = useCallback(async (roomCode: string) => {
    const ws = wsRef.current;
    const stream = streamRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !stream) return;

    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // Ignore close errors
      }
    }

    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    pcRef.current = pc;

    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    pc.onicecandidate = (event) => {
      if (event.candidate && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'webrtc:ice',
            code: roomCode,
            candidate: event.candidate,
          })
        );
      }
    };

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      ws.send(
        JSON.stringify({
          type: 'webrtc:offer',
          code: roomCode,
          sdp: offer,
        })
      );
    } catch {
      // WebSocket frame relay still continues seamlessly
    }
  }, []);

  const startStreaming = async (nextFacing: 'environment' | 'user' = facingMode) => {
    const cleanCode = code.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setErrorMsg(
        lang === 'en'
          ? 'Enter a valid 6-digit pairing code.'
          : '6 оронтой холболтын кодыг зөв оруулна уу.'
      );
      return;
    }

    // Камер нээхээс ӨМНӨ 6 оронтой код веб дээрх идэвхтэй кодтой таарч буй эсэхийг шалгана
    setErrorMsg(null);
    setValidatingCode(true);
    try {
      let statusData: { exists?: boolean; hasViewer?: boolean } | null = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        const resp = await fetch(getSignalHttpUrl(`/api/pairing/status?code=${cleanCode}`));
        if (!resp.ok) {
          setValidatingCode(false);
          setErrorMsg(
            lang === 'en'
              ? "Couldn't verify the 6-digit pairing code."
              : '6 оронтой холболтын кодыг шалгахад алдаа гарлаа.'
          );
          return;
        }
        statusData = (await resp.json()) as {
          exists?: boolean;
          hasViewer?: boolean;
        };
        if (statusData.exists) break;
        if (attempt === 0) {
          await new Promise((r) => window.setTimeout(r, 450));
        }
      }

      if (!statusData?.exists) {
        setValidatingCode(false);
        setErrorMsg(
          lang === 'en'
            ? `Code "${cleanCode}" doesn't match the active code on your desktop. Check the "Pair Phone Camera" window and try again.`
            : `«${cleanCode}» код компьютерийн дэлгэц дээрх идэвхтэй кодтой таарахгүй байна. Компьютер дээрх «Утасны камер холбох» цонхны кодыг шалгаад дахин оруулна уу.`
        );
        return;
      }
    } catch {
      setValidatingCode(false);
      setErrorMsg(
        lang === 'en'
          ? 'Unable to reach the server to verify your code. Check your connection and try again.'
          : 'Сервертэй холбогдож 6 оронтой кодыг баталгаажуулж чадсангүй. Сүлжээ болон серверийг шалгана уу.'
      );
      return;
    }
    setValidatingCode(false);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg(
        lang === 'en'
          ? 'Camera streaming requires HTTPS and a modern mobile browser.'
          : 'Камер асаахын тулд HTTPS холболт болон орчин үеийн утасны хөтөч шаардлагатай.'
      );
      return;
    }

    cleanupBroadcast(false);
    setErrorMsg(null);
    setPeerState('connecting');
    setFramesSent(0);

    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: nextFacing },
          width: { ideal: 1280 },
          height: { ideal: 720 },
          aspectRatio: { ideal: 16 / 9 },
          frameRate: { ideal: 15, max: 24 },
        },
        audio: false,
      });

      streamRef.current = mediaStream;
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
        await videoRef.current.play().catch(() => undefined);
      }

      const ws = new WebSocket(getSignalWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        ws.send(
          JSON.stringify({
            type: 'phone:join',
            code: cleanCode,
            deviceName:
              deviceName.trim() || (lang === 'en' ? 'Phone Camera' : 'Гар утасны камер'),
          })
        );
      };

      ws.onmessage = async (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        if (msg.type === 'phone:rejected') {
          cleanupBroadcast(false);
          setErrorMsg(
            typeof msg.message === 'string' && msg.message
              ? msg.message
              : lang === 'en'
                ? "That 6-digit code doesn't match any active pairing session."
                : '6 оронтой код веб дээрх идэвхтэй кодтой таарахгүй байна.'
          );
          return;
        }
        if (msg.type === 'phone:joined') {
          setPeerState('live');
          if (Number(msg.viewersCount || 0) > 0) {
            void createAndSendOffer(cleanCode);
          }
        } else if (msg.type === 'viewer:ready') {
          void createAndSendOffer(cleanCode);
        } else if (msg.type === 'webrtc:answer' && msg.sdp && pcRef.current) {
          try {
            await pcRef.current.setRemoteDescription(
              new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit)
            );
          } catch {
            // Frame relay remains active
          }
        } else if (msg.type === 'webrtc:ice' && msg.candidate && pcRef.current) {
          try {
            await pcRef.current.addIceCandidate(
              new RTCIceCandidate(msg.candidate as RTCIceCandidateInit)
            );
          } catch {
            // Ignore ICE error
          }
        }
      };

      ws.onerror = () => {
        setWsConnected(false);
        setErrorMsg(
          lang === 'en'
            ? 'Lost connection to the streaming server.'
            : 'Сервертэй WebSocket холболт тогтоож чадсангүй.'
        );
      };

      ws.onclose = () => {
        setWsConnected(false);
      };

      const canvas = canvasRef.current || document.createElement('canvas');
      canvasRef.current = canvas;
      canvas.width = 640;
      canvas.height = 360;
      const ctx = canvas.getContext('2d');

      timerRef.current = window.setInterval(() => {
        const video = videoRef.current;
        const activeWs = wsRef.current;
        if (!video || !ctx || !activeWs || activeWs.readyState !== WebSocket.OPEN) return;
        if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;

        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const targetRatio = canvas.width / canvas.height;
        const srcRatio = vw / vh;
        let sx = 0;
        let sy = 0;
        let sw = vw;
        let sh = vh;
        if (srcRatio > targetRatio) {
          sw = vh * targetRatio;
          sx = (vw - sw) * 0.5;
        } else if (srcRatio < targetRatio) {
          sh = vw / targetRatio;
          sy = (vh - sh) * 0.5;
        }

        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
        const frame = canvas.toDataURL('image/jpeg', 0.68);
        activeWs.send(
          JSON.stringify({
            type: 'video:frame',
            code: cleanCode,
            frame,
            ts: Date.now(),
          })
        );
        setFramesSent((n) => n + 1);
      }, 150);

      setStreaming(true);
    } catch (err) {
      cleanupBroadcast(false);
      const message = err instanceof Error ? err.message : '';
      if (/Permission|NotAllowed/i.test(message)) {
        setErrorMsg(
          lang === 'en'
            ? 'Camera access was blocked. Allow camera permissions in your browser settings to stream.'
            : 'Утасны камер ашиглах зөвшөөрөл татгалзсан байна. Хөтчийн тохиргооноос камер зөвшөөрнө үү.'
        );
      } else {
        setErrorMsg(
          lang === 'en'
            ? "Couldn't open your phone camera. Close other apps using the camera and try again."
            : 'Утасны камер нээж чадсангүй. Өөр апп камер ашиглаагүй эсэхийг шалгана уу.'
        );
      }
    }
  };

  const handleFlipCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (streaming) {
      void startStreaming(next);
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#efece6] text-[#161616] dark:bg-[#040503] dark:text-[#efece6] transition-colors duration-300">
      {/* Вебтэй ижил дээд навигацийн хэсэг (урд талын вектор дүрсгүй SENTINEL AI) */}
      <header className="sticky top-0 z-50 border-b border-[#d7d3ca] dark:border-[#262523] bg-[#efece6]/92 dark:bg-[#040503]/92 backdrop-blur-xl">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-8 lg:px-12 h-[68px] flex items-center justify-between gap-3">
          <a
            href="/"
            className="text-base sm:text-lg font-bold tracking-[0.14em] uppercase text-[#161616] dark:text-[#efece6] whitespace-nowrap shrink-0"
          >
            SENTINEL AI
          </a>

          <nav
            aria-label={lang === 'en' ? 'Main menu' : 'Үндсэн цэс'}
            className="hidden lg:flex items-center gap-6 text-sm font-medium"
          >
            {navLinks.map((item) => (
              <a
                key={item.key}
                href={item.href}
                className={`py-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  item.key === 'monitoring'
                    ? 'text-[#161616] dark:text-[#efece6]'
                    : 'text-[#65635e] hover:text-[#161616] dark:text-[#8e8c87] dark:hover:text-[#efece6]'
                }`}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ${
                peerState === 'live' && wsConnected
                  ? 'bg-[#237a4b]/15 text-[#237a4b] dark:bg-[#237a4b]/20 dark:text-[#5fb477] border border-[#237a4b]/35 dark:border-[#5fb477]/40'
                  : 'bg-[#ffffff] dark:bg-[#161616] text-[#65635e] dark:text-[#bfbcb7] border border-[#d7d3ca] dark:border-[#302f2f]'
              }`}
            >
              {wsConnected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              <span>
                {peerState === 'live' && wsConnected
                  ? lang === 'en'
                    ? 'Streaming Live'
                    : 'Шууд дамжуулж байна'
                  : peerState === 'connecting'
                    ? lang === 'en'
                      ? 'Connecting...'
                      : 'Холбогдож байна...'
                    : lang === 'en'
                      ? 'Ready'
                      : 'Бэлэн'}
              </span>
            </span>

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
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label={
                lang === 'en'
                  ? theme === 'dark'
                    ? 'Switch to light mode'
                    : 'Switch to dark mode'
                  : theme === 'dark'
                    ? 'Цайвар горим руу шилжих'
                    : 'Харанхуй горим руу шилжих'
              }
              className="p-2 rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#161616] text-[#161616] dark:text-[#efece6] hover:border-[#8e8c87] transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Гар утас ба таблет цэс (вебийн утасны хувилбартай ижил icon харагдац) */}
        <nav
          aria-label={lang === 'en' ? 'Mobile and tablet menu' : 'Гар утас болон таблетын цэс'}
          className="lg:hidden border-t border-[#e7e4de] dark:border-[#262523] bg-[#efece6]/96 dark:bg-[#040503]/96"
        >
          <div className="mx-auto max-w-[1280px] px-2 sm:px-6 h-12 flex items-center justify-around gap-1">
            {navLinks.map((item) => {
              const active = item.key === 'monitoring';
              return (
                <a
                  key={item.key}
                  href={item.href}
                  aria-label={item.label}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex items-center justify-center rounded-full px-3 py-1.5 sm:px-4 text-xs font-semibold transition-colors ${
                    active
                      ? 'text-[#161616] dark:text-[#efece6] bg-[#ffffff] dark:bg-[#1c1b19] border border-[#d7d3ca] dark:border-[#3d3b38] shadow-xs'
                      : 'text-[#65635e] dark:text-[#8e8c87] hover:text-[#161616] dark:hover:text-[#efece6]'
                  }`}
                >
                  <span className="flex sm:hidden relative items-center justify-center w-5 h-5">
                    {item.icon}
                  </span>
                  <span className="hidden sm:inline-flex items-center whitespace-nowrap">
                    {item.label}
                  </span>
                </a>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-[560px] flex-1 px-4 sm:px-6 py-6 space-y-4">
        <div className="rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#161616] dark:text-[#efece6]">
            <Smartphone className="w-4 h-4 text-[#237a4b] dark:text-[#a5efd9]" />
            <span>
              {lang === 'en' ? 'Phone Camera Stream' : 'Утасны камер шууд дамжуулагч'}
            </span>
          </div>
          <p className="text-xs text-[#65635e] dark:text-[#8e8c87] leading-relaxed">
            {lang === 'en'
              ? 'Enter the 6-digit code from your desktop dashboard and tap "Start Streaming." The camera won\'t turn on unless the code matches.'
              : 'Компьютерийн дэлгэц дээрх 6 оронтой кодыг баталгаажуулаад «Камер асааж дамжуулах» товчийг дарна уу. Код таарахгүй бол камер асахгүй.'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[#65635e] dark:text-[#8e8c87] mb-1">
                {lang === 'en' ? '6-digit pairing code' : '6 оронтой холболтын код'}
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="482915"
                disabled={streaming || validatingCode}
                className="w-full px-3 py-2 text-sm font-mono-tabular tracking-[0.2em] border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6] disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#65635e] dark:text-[#8e8c87] mb-1">
                {lang === 'en' ? 'Device name' : 'Төхөөрөмжийн нэр'}
              </label>
              <input
                type="text"
                maxLength={40}
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                disabled={streaming || validatingCode}
                className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6] disabled:opacity-60"
              />
            </div>
          </div>
        </div>

        {/* Live Phone Camera Preview */}
        <div className="relative aspect-video w-full rounded-[20px] overflow-hidden border border-[#d7d3ca] dark:border-[#302f2f] bg-[#141412] dark:bg-[#111110]">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${streaming ? 'opacity-100' : 'opacity-20'}`}
          />
          {!streaming && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 space-y-2">
              <Camera className="w-8 h-8 text-[#bfbcb7]" />
              <div className="text-xs font-medium text-[#efece6]">
                {lang === 'en' ? 'Camera is off' : 'Камер идэвхжээгүй байна'}
              </div>
            </div>
          )}
          {streaming && (
            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-[11px] font-mono-tabular bg-black/60 backdrop-blur-sm rounded-full px-3 py-1.5 text-[#efece6]">
              <span className="flex items-center gap-1.5 text-[#5fb477]">
                <span className="w-2 h-2 rounded-full bg-[#ed5145] animate-pulse" />
                LIVE ·{' '}
                {lang === 'en'
                  ? facingMode === 'environment'
                    ? 'Rear Camera'
                    : 'Front Camera'
                  : facingMode === 'environment'
                    ? 'Арын камер'
                    : 'Урд камер'}
              </span>
              <span>
                {framesSent} {lang === 'en' ? 'frames' : 'кадр'}
              </span>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="rounded-[14px] border border-[#ba3d2c]/35 dark:border-[#ed5145]/40 bg-[#ba3d2c]/10 dark:bg-[#ed5145]/10 px-4 py-3 text-xs text-[#ba3d2c] dark:text-[#ed5145]">
            {errorMsg}
          </div>
        )}

        {peerState === 'live' && wsConnected && (
          <div className="rounded-[14px] border border-[#237a4b]/35 dark:border-[#5fb477]/35 bg-[#237a4b]/10 dark:bg-[#5fb477]/10 px-4 py-2.5 text-xs text-[#237a4b] dark:text-[#5fb477] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {lang === 'en'
                ? 'Streaming live to your dashboard. Keep this tab open.'
                : 'Компьютерийн хяналтын самбарт шууд холбогдлоо. Энэ цонхыг нээлттэй үлдээнэ үү.'}
            </span>
          </div>
        )}

        <div className="flex flex-wrap gap-2.5">
          {!streaming ? (
            <button
              type="button"
              disabled={validatingCode}
              onClick={() => startStreaming(facingMode)}
              className="flex-1 rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 disabled:opacity-60 py-3 px-5 text-xs font-semibold flex items-center justify-center gap-2 transition-opacity cursor-pointer"
            >
              <Video className="w-4 h-4" />
              <span>
                {validatingCode
                  ? lang === 'en'
                    ? 'Verifying code...'
                    : 'Код шалгаж байна...'
                  : lang === 'en'
                    ? 'Start Streaming'
                    : 'Камер асааж дамжуулах'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => cleanupBroadcast(true)}
              className="flex-1 rounded-full bg-[#ed5145] text-white py-3 px-5 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Square className="w-4 h-4" />
              <span>{lang === 'en' ? 'Stop Streaming' : 'Дамжуулалт зогсоох'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleFlipCamera}
            className="rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#161616] hover:border-[#8e8c87] text-[#161616] dark:text-[#efece6] py-3 px-4 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'Flip Camera' : 'Камер эргүүлэх'}</span>
          </button>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-[560px] px-4 sm:px-6 py-4 border-t border-[#d7d3ca] dark:border-[#262523] flex items-center justify-between text-[11px] text-[#65635e] dark:text-[#8e8c87]">
        <span>{lang === 'en' ? 'WebRTC + WebSocket live feed' : 'WebRTC + WebSocket шууд суваг'}</span>
        <a href="/" className="text-[#161616] dark:text-[#efece6] underline">
          {lang === 'en' ? 'Go to Dashboard' : 'Хяналтын самбар нээх'}
        </a>
      </footer>
    </div>
  );
};
