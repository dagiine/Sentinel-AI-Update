import { useEffect, useMemo, useRef, useState } from 'react';
import { getSignalHttpUrl, getSignalWsUrl } from '../lib/signalUrl';

interface UsePhoneCameraViewerOptions {
  openPhoneDialog: boolean;
  onPhoneConnected: (cameraId: string) => void;
}

/**
 * Компьютерийн хяналтын самбар дээр утасны камерыг 6 оронтой код болон QR-аар
 * шууд хүлээж авах hook (WebSocket + WebRTC + JPEG кадр дамжуулалт).
 */
export function usePhoneCameraViewer({
  openPhoneDialog,
  onPhoneConnected,
}: UsePhoneCameraViewerOptions) {
  const [phoneCamLabel] = useState<string>('Утасны камер');
  const [phonePairingCode, setPhonePairingCode] = useState<string>(() =>
    String(Math.floor(100000 + Math.random() * 900000))
  );
  const [phonePairingNote, setPhonePairingNote] = useState<string | null>(null);
  const [phoneLiveConnected, setPhoneLiveConnected] = useState<boolean>(false);
  const [phoneDeviceName, setPhoneDeviceName] = useState<string>('Гар утас');
  const [phoneLiveStream, setPhoneLiveStream] = useState<MediaStream | null>(null);
  const [phoneLiveFrameUrl, setPhoneLiveFrameUrl] = useState<string | null>(null);
  const [phonePublicOrigin, setPhonePublicOrigin] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.origin : ''
  );

  const viewerWsRef = useRef<WebSocket | null>(null);
  const viewerPcRef = useRef<RTCPeerConnection | null>(null);
  const onPhoneConnectedRef = useRef(onPhoneConnected);
  onPhoneConnectedRef.current = onPhoneConnected;

  // Утас QR уншуулахад нээгдэх хаяг (/?mobile=1&code=... нь Vercel болон статик сервер дээр 404 гарахгүй)
  const phoneQrUrl = useMemo(() => {
    const cleanBase = (phonePublicOrigin || '').trim().replace(/\/+$/, '');
    return `${cleanBase}/?mobile=1&code=${phonePairingCode}`;
  }, [phonePublicOrigin, phonePairingCode]);

  // Сервер дээр одоогийн 6 оронтой кодын өрөөг заавал үүсгэх (анхны холболт болон цонх нээх үед)
  const ensureServerRoom = async (code: string, previousCode?: string) => {
    try {
      await fetch(getSignalHttpUrl('/api/pairing/create'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          previousCode,
          cameraId: 'CAM-MOBILE',
          label: phoneCamLabel.trim() || 'Утасны камер',
        }),
      });
    } catch {
      // WebSocket-оор viewer:join илгээхэд өрөө автоматаар үүснэ
    }
  };

  // Шинэ 6 оронтой холболтын код үүсгэж серверт өрөө нээх
  const generatePairingCode = async () => {
    const previousCode = phonePairingCode;
    const nextCode = String(Math.floor(100000 + Math.random() * 900000));
    setPhonePairingCode(nextCode);
    setPhoneLiveConnected(false);
    setPhoneLiveStream(null);
    setPhoneLiveFrameUrl(null);
    setPhonePairingNote(null);

    await ensureServerRoom(nextCode, previousCode);
  };

  // Төлөв шалгах товч дарахад серверээс утас холбогдсон эсэхийг асуух
  const checkPairingStatus = async () => {
    try {
      const response = await fetch(getSignalHttpUrl(`/api/pairing/status?code=${phonePairingCode}`));
      const data = (await response.json()) as {
        exists?: boolean;
        phoneConnected?: boolean;
        deviceName?: string;
      };
      if (data.phoneConnected) {
        setPhoneLiveConnected(true);
        if (data.deviceName) setPhoneDeviceName(data.deviceName);
        setPhonePairingNote('Утас амжилттай холбогдсон байна.');
      } else {
        if (!data.exists) {
          await ensureServerRoom(phonePairingCode);
        }
        setPhonePairingNote(
          'Утас хараахан холбогдоогүй байна. Утсаараа QR кодыг уншуулж «Камер асааж дамжуулах» дарна уу.'
        );
      }
    } catch {
      setPhonePairingNote('Серверийн төлөв шалгах үед алдаа гарлаа.');
    }
  };

  // Цонх нээгдэх бүрд одоогийн 6 оронтой код сервер дээр идэвхтэй байгаа эсэхийг баталгаажуулах
  useEffect(() => {
    if (!openPhoneDialog) return;
    void ensureServerRoom(phonePairingCode);
    const activeWs = viewerWsRef.current;
    if (activeWs && activeWs.readyState === WebSocket.OPEN) {
      activeWs.send(
        JSON.stringify({
          type: 'viewer:join',
          code: phonePairingCode,
          cameraId: 'CAM-MOBILE',
          label: phoneCamLabel.trim() || 'Утасны камер',
        })
      );
    }
  }, [openPhoneDialog, phonePairingCode, phoneCamLabel]);

  // Веб хяналтын самбар нээлттэй байх хугацаанд 6 оронтой кодын өрөөг серверт идэвхтэй байлгана
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let disposed = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    void ensureServerRoom(phonePairingCode);

    const setupPeerConnection = (ws: WebSocket) => {
      if (viewerPcRef.current) {
        try {
          viewerPcRef.current.close();
        } catch {
          // Алдааг алгасах
        }
      }

      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });

      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          setPhoneLiveStream(event.streams[0]);
          setPhoneLiveConnected(true);
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'webrtc:ice',
              code: phonePairingCode,
              candidate: event.candidate,
            })
          );
        }
      };

      viewerPcRef.current = pc;
      return pc;
    };

    const connectWs = () => {
      if (disposed) return;

      const ws = new WebSocket(getSignalWsUrl());
      viewerWsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        ws.send(
          JSON.stringify({
            type: 'viewer:join',
            code: phonePairingCode,
            cameraId: 'CAM-MOBILE',
            label: phoneCamLabel.trim() || 'Утасны камер',
          })
        );
        if (pingTimer !== null) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'viewer:ping', code: phonePairingCode }));
          }
        }, 20000);
      };

      ws.onmessage = async (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        if (msg.type === 'room:state' || msg.type === 'phone:connected') {
          const connected = msg.type === 'phone:connected' || Boolean(msg.phoneConnected);
          if (connected) {
            setPhoneLiveConnected(true);
            if (typeof msg.deviceName === 'string' && msg.deviceName) {
              setPhoneDeviceName(msg.deviceName);
            }
            onPhoneConnectedRef.current('CAM-MOBILE');
          }
        } else if (msg.type === 'phone:disconnected') {
          setPhoneLiveConnected(false);
          setPhoneLiveStream(null);
          setPhoneLiveFrameUrl(null);
          if (viewerPcRef.current) {
            try {
              viewerPcRef.current.close();
            } catch {
              // Алдааг алгасах
            }
            viewerPcRef.current = null;
          }
        } else if (msg.type === 'video:frame' && typeof msg.frame === 'string') {
          setPhoneLiveConnected(true);
          setPhoneLiveFrameUrl(msg.frame);
        } else if (msg.type === 'webrtc:offer' && msg.sdp) {
          const pc = setupPeerConnection(ws);
          try {
            await pc.setRemoteDescription(
              new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit)
            );
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'webrtc:answer',
                  code: phonePairingCode,
                  sdp: answer,
                })
              );
            }
          } catch {
            // WebRTC амжилтгүй бол JPEG кадр дамжуулалт үргэлжилнэ
          }
        } else if (msg.type === 'webrtc:ice' && msg.candidate && viewerPcRef.current) {
          try {
            await viewerPcRef.current.addIceCandidate(
              new RTCIceCandidate(msg.candidate as RTCIceCandidateInit)
            );
          } catch {
            // ICE алдааг алгасах
          }
        }
      };

      ws.onclose = () => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (viewerWsRef.current === ws) {
          viewerWsRef.current = null;
        }
        if (!disposed) {
          reconnectTimer = window.setTimeout(connectWs, 1200);
        }
      };

      ws.onerror = () => {
        // onclose дахин холболтыг хариуцна
      };
    };

    connectWs();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      const currentWs = viewerWsRef.current;
      viewerWsRef.current = null;
      if (currentWs) {
        try {
          currentWs.close();
        } catch {
          // Алдааг алгасах
        }
      }
      if (viewerPcRef.current) {
        try {
          viewerPcRef.current.close();
        } catch {
          // Алдааг алгасах
        }
        viewerPcRef.current = null;
      }
    };
  }, [phonePairingCode, phoneCamLabel]);

  return {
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
  };
}
