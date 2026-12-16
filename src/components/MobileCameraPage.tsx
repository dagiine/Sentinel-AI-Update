import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Square,
  Video,
  Wifi,
  WifiOff,
} from 'lucide-react';

interface MobileCameraPageProps {
  initialCode?: string;
}

export const MobileCameraPage: React.FC<MobileCameraPageProps> = ({ initialCode = '' }) => {
  const [code, setCode] = useState(() => initialCode.replace(/\D/g, '').slice(0, 6));
  const [deviceName, setDeviceName] = useState('Утасны камер');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [streaming, setStreaming] = useState(false);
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

  const cleanupBroadcast = useCallback((notifyStop = true) => {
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
  }, [code]);

  useEffect(() => {
    return () => {
      cleanupBroadcast(true);
    };
  }, [cleanupBroadcast]);

  const createAndSendOffer = useCallback(
    async (roomCode: string) => {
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
    },
    []
  );

  const startStreaming = async (nextFacing: 'environment' | 'user' = facingMode) => {
    const cleanCode = code.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setErrorMsg('6 оронтой холболтын кодыг зөв оруулна уу.');
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Камер асаахын тулд HTTPS холболт болон орчин үеийн утасны хөтөч шаардлагатай.');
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
          width: { ideal: 640 },
          height: { ideal: 360 },
          frameRate: { ideal: 15, max: 24 },
        },
        audio: false,
      });

      streamRef.current = mediaStream;
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
        await videoRef.current.play().catch(() => undefined);
      }

      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${wsProto}//${window.location.host}/ws/signal`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        ws.send(
          JSON.stringify({
            type: 'phone:join',
            code: cleanCode,
            deviceName: deviceName.trim() || 'Гар утасны камер',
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
        setErrorMsg('Сервертэй WebSocket холболт тогтоож чадсангүй.');
      };

      ws.onclose = () => {
        setWsConnected(false);
      };

      // Reliable live JPEG frame relay (6 fps) so any network/CGNAT works immediately
      const canvas = canvasRef.current || document.createElement('canvas');
      canvasRef.current = canvas;
      canvas.width = 480;
      canvas.height = 270;
      const ctx = canvas.getContext('2d');

      timerRef.current = window.setInterval(() => {
        const video = videoRef.current;
        const activeWs = wsRef.current;
        if (!video || !ctx || !activeWs || activeWs.readyState !== WebSocket.OPEN) return;
        if (video.readyState < 2) return;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const frame = canvas.toDataURL('image/jpeg', 0.62);
        activeWs.send(
          JSON.stringify({
            type: 'video:frame',
            code: cleanCode,
            frame,
            ts: Date.now(),
          })
        );
        setFramesSent((n) => n + 1);
      }, 160);

      setStreaming(true);
    } catch (err) {
      cleanupBroadcast(false);
      const message = err instanceof Error ? err.message : '';
      if (/Permission|NotAllowed/i.test(message)) {
        setErrorMsg('Утасны камер ашиглах зөвшөөрөл татгалзсан байна. Хөтчийн тохиргооноос камер зөвшөөрнө үү.');
      } else {
        setErrorMsg('Утасны камер нээж чадсангүй. Өөр апп камер ашиглаагүй эсэхийг шалгана уу.');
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
    <div className="min-h-[100dvh] bg-[#040503] text-[#efece6] flex flex-col justify-between p-4 sm:p-6">
      <header className="mx-auto w-full max-w-[520px] flex items-center justify-between pb-4 border-b border-[#262523]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#a5efd9]" />
          <span className="text-sm font-bold tracking-[0.14em] uppercase">SENTINEL AI</span>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ${
            peerState === 'live' && wsConnected
              ? 'bg-[#237a4b]/20 text-[#5fb477] border border-[#5fb477]/40'
              : 'bg-[#161616] text-[#bfbcb7] border border-[#302f2f]'
          }`}
        >
          {wsConnected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
          <span>
            {peerState === 'live' && wsConnected
              ? 'Шууд дамжуулж байна'
              : peerState === 'connecting'
                ? 'Холбогдож байна...'
                : 'Бэлэн'}
          </span>
        </span>
      </header>

      <main className="mx-auto w-full max-w-[520px] flex-1 py-5 space-y-4">
        <div className="rounded-[20px] border border-[#302f2f] bg-[#111110] p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Smartphone className="w-4 h-4 text-[#a5efd9]" />
            <span>Утасны камер шууд дамжуулагч</span>
          </div>
          <p className="text-xs text-[#8e8c87] leading-relaxed">
            Компьютерийн дэлгэц дээрх 6 оронтой кодыг баталгаажуулаад «Камер асааж дамжуулах» товчийг дарна уу.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[#8e8c87] mb-1">6 оронтой холболтын код</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="482915"
                disabled={streaming}
                className="w-full px-3 py-2 text-sm font-mono-tabular tracking-[0.2em] border border-[#302f2f] rounded-[12px] bg-[#161616] text-[#efece6] disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#8e8c87] mb-1">Төхөөрөмжийн нэр</label>
              <input
                type="text"
                maxLength={40}
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                disabled={streaming}
                className="w-full px-3 py-2 text-xs border border-[#302f2f] rounded-[12px] bg-[#161616] text-[#efece6] disabled:opacity-60"
              />
            </div>
          </div>
        </div>

        {/* Live Phone Camera Preview */}
        <div className="relative aspect-video w-full rounded-[20px] overflow-hidden border border-[#302f2f] bg-[#111110]">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${streaming ? 'opacity-100' : 'opacity-20'}`}
          />
          {!streaming && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 space-y-2">
              <Camera className="w-8 h-8 text-[#8e8c87]" />
              <div className="text-xs font-medium text-[#bfbcb7]">
                Камер идэвхжээгүй байна
              </div>
            </div>
          )}
          {streaming && (
            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-[11px] font-mono-tabular bg-black/60 backdrop-blur-sm rounded-full px-3 py-1.5">
              <span className="flex items-center gap-1.5 text-[#5fb477]">
                <span className="w-2 h-2 rounded-full bg-[#ed5145] animate-pulse" />
                LIVE · {facingMode === 'environment' ? 'Арын камер' : 'Урд камер'}
              </span>
              <span>{framesSent} кадр</span>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="rounded-[14px] border border-[#ed5145]/40 bg-[#ed5145]/10 px-4 py-3 text-xs text-[#ed5145]">
            {errorMsg}
          </div>
        )}

        {peerState === 'live' && wsConnected && (
          <div className="rounded-[14px] border border-[#5fb477]/35 bg-[#5fb477]/10 px-4 py-2.5 text-xs text-[#5fb477] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Компьютерийн хяналтын самбарт шууд холбогдлоо. Энэ цонхыг нээлттэй үлдээнэ үү.</span>
          </div>
        )}

        <div className="flex flex-wrap gap-2.5">
          {!streaming ? (
            <button
              type="button"
              onClick={() => startStreaming(facingMode)}
              className="flex-1 rounded-full bg-[#efece6] text-[#161616] py-3 px-5 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Video className="w-4 h-4" />
              <span>Камер асааж дамжуулах</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => cleanupBroadcast(true)}
              className="flex-1 rounded-full bg-[#ed5145] text-white py-3 px-5 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Square className="w-4 h-4" />
              <span>Дамжуулалт зогсоох</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleFlipCamera}
            className="rounded-full border border-[#302f2f] bg-[#161616] text-[#efece6] py-3 px-4 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Камер солих</span>
          </button>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-[520px] pt-3 border-t border-[#262523] flex items-center justify-between text-[11px] text-[#8e8c87]">
        <span>WebRTC + WebSocket шууд суваг</span>
        <a href="/" className="text-[#efece6] underline">
          Хяналтын самбар нээх
        </a>
      </footer>
    </div>
  );
};
