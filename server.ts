import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';

/**
 * SENTINEL AI — Node.js + Express + WebSocket (Signaling) сервер
 *
 * 6 оронтой холболтын код нь утас болон компьютерын дэлгэцийг нэг өрөөнд (PairingRoom)
 * холбох түлхүүр юм.
 * Анхаар: WebSocket (/ws/signal) болон санах ойн `rooms` нь байнгын ажиллагаатай
 * Node сервер (Render, Railway, Fly.io г.м) дээр ажиллана.
 */
interface PairingRoom {
  code: string;
  cameraId: string;
  label: string;
  deviceName: string;
  createdAt: number;
  phoneConnected: boolean;
  broadcaster: WebSocket | null;
  viewers: Set<WebSocket>;
}

const PORT = Number(process.env.PORT) || 3000;
const ROOM_TTL_MS = 30 * 60 * 1000; // 30 минут идэвхгүй өрөөг цэвэрлэнэ
const rooms = new Map<string, PairingRoom>(); // Түлхүүр = 6 оронтой код

// Зөвхөн 6 оронтой тоон кодыг хүчинтэйд тооцно
function sanitizeCode(raw: unknown): string {
  const digits = String(raw ?? '').replace(/\D/g, '').slice(0, 6);
  return digits.length === 6 ? digits : '';
}

function getOrCreateRoom(code: string, cameraId = 'CAM-MOBILE', label = 'Утасны камер'): PairingRoom {
  let room = rooms.get(code);
  if (!room) {
    room = {
      code,
      cameraId: String(cameraId || 'CAM-MOBILE').slice(0, 24),
      label: String(label || 'Утасны камер').slice(0, 60),
      deviceName: 'Гар утас',
      createdAt: Date.now(),
      phoneConnected: false,
      broadcaster: null,
      viewers: new Set(),
    };
    rooms.set(code, room);
  }
  return room;
}

function safeSend(ws: WebSocket | null | undefined, payload: Record<string, unknown>) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (now - room.createdAt > ROOM_TTL_MS && !room.phoneConnected && room.viewers.size === 0) {
      rooms.delete(code);
    }
  }
}, 60 * 1000).unref();

async function startServer() {
  const app = express();
  // Same-origin proxy to the local STG-NF Python service.
  // Keep the Python service bound to localhost during development.
  app.post('/api/ml/analyze-video', express.raw({type:'application/octet-stream', limit:'100mb'}), async (req, res) => {
    if (!Buffer.isBuffer(req.body)) {res.status(415).json({detail:'Expected video bytes'}); return;}
    try {
      const origin = process.env.SENTINEL_ML_ORIGIN || 'http://127.0.0.1:8000';
      const url = new URL('/api/ml/analyze-video', origin);
      url.searchParams.set('ext', String(req.query.ext || 'mp4'));
      const upstream = await fetch(url, {method:'POST', headers:{'Content-Type':'application/octet-stream'},
        body: new Uint8Array(req.body), signal: AbortSignal.timeout(900000)});
      res.status(upstream.status).type('application/json').send(await upstream.text());
    } catch {res.status(503).json({detail:'Video analysis backend unavailable or timed out'});}
  });
  app.use('/api/ml', express.json({ limit: '8mb' }));
  app.post('/api/ml/analyze-tracks', async (req, res) => {
    try {
      const origin = process.env.SENTINEL_ML_ORIGIN || 'http://127.0.0.1:8000';
      const upstream = await fetch(new URL('/api/ml/analyze-tracks', origin), {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify(req.body), signal: AbortSignal.timeout(120000),
      });
      res.status(upstream.status).type('application/json').send(await upstream.text());
    } catch {
      res.status(503).json({detail:'STG-NF Python backend is unavailable'});
    }
  });
  app.get('/api/ml/health', async (_req,res) => {
    try {
      const upstream = await fetch(new URL('/api/ml/health', process.env.SENTINEL_ML_ORIGIN || 'http://127.0.0.1:8000'), {signal:AbortSignal.timeout(30000)});
      res.status(upstream.status).type('application/json').send(await upstream.text());
    } catch {res.status(503).json({detail:'STG-NF Python backend is unavailable'});}
  });
  app.use(express.json({ limit: '1mb' }));

  // Vercel гэх мэт өөр домэйноос /api/pairing/* дуудах боломж олгох CORS тохиргоо
  app.use('/api/pairing', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // 1. 6 оронтой холболтын өрөө үүсгэх REST API (Компьютер эсвэл QR нээх үед дуудна)
  app.post('/api/pairing/create', (req, res) => {
    const body = req.body || {};
    const prevCode = sanitizeCode(body.previousCode);
    const requested = sanitizeCode(body.code);
    const code = requested || String(Math.floor(100000 + Math.random() * 900000));
    if (prevCode && prevCode !== code && rooms.has(prevCode)) {
      const prevRoom = rooms.get(prevCode)!;
      if (!prevRoom.phoneConnected && prevRoom.viewers.size === 0) {
        rooms.delete(prevCode);
      }
    }
    const room = getOrCreateRoom(code, body.cameraId, body.label);
    room.createdAt = Date.now();
    if (body.cameraId) room.cameraId = String(body.cameraId).slice(0, 24);
    if (body.label) room.label = String(body.label).slice(0, 60);

    res.json({
      ok: true,
      code: room.code,
      cameraId: room.cameraId,
      label: room.label,
      phoneConnected: room.phoneConnected,
      expiresAt: room.createdAt + ROOM_TTL_MS,
    });
  });

  // 2. Утас холбогдсон эсэх болон веб дээр идэвхтэй код байгаа эсэхийг шалгах REST API
  app.get('/api/pairing/status', (req, res) => {
    const code = sanitizeCode(req.query.code);
    if (!code) {
      res.status(400).json({ exists: false, hasViewer: false, error: '6 оронтой код буруу байна.' });
      return;
    }
    const room = rooms.get(code);
    if (!room) {
      res.json({ exists: false, hasViewer: false, phoneConnected: false });
      return;
    }
    res.json({
      exists: true,
      hasViewer: room.viewers.size > 0,
      code: room.code,
      cameraId: room.cameraId,
      label: room.label,
      deviceName: room.deviceName,
      phoneConnected: room.phoneConnected,
    });
  });

  // 3. WebSocket Signaling сервер (/ws/signal)
  // Утас (phone:join) болон компьютер (viewer:join)-ийг 6 оронтой кодоор холбож,
  // WebRTC SDP/ICE болон video:frame дүрсийг дамжуулна.
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/signal' });

  wss.on('connection', (ws) => {
    let joinedCode = '';
    let role: 'viewer' | 'phone' | null = null;

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');
      const code = sanitizeCode(msg.code || joinedCode);

      if (type === 'viewer:join') {
        if (!code) {
          safeSend(ws, { type: 'error', message: '6 оронтой код шаардлагатай.' });
          return;
        }
        if (joinedCode && joinedCode !== code && rooms.has(joinedCode) && role === 'viewer') {
          const prevRoom = rooms.get(joinedCode)!;
          prevRoom.viewers.delete(ws);
          if (prevRoom.viewers.size === 0 && !prevRoom.phoneConnected) {
            rooms.delete(joinedCode);
          }
        }
        const room = getOrCreateRoom(
          code,
          typeof msg.cameraId === 'string' ? msg.cameraId : 'CAM-MOBILE',
          typeof msg.label === 'string' ? msg.label : 'Утасны камер'
        );
        if (typeof msg.cameraId === 'string' && msg.cameraId.trim()) {
          room.cameraId = msg.cameraId.trim().slice(0, 24);
        }
        if (typeof msg.label === 'string' && msg.label.trim()) {
          room.label = msg.label.trim().slice(0, 60);
        }
        room.viewers.add(ws);
        joinedCode = code;
        role = 'viewer';

        safeSend(ws, {
          type: 'room:state',
          code: room.code,
          phoneConnected: room.phoneConnected,
          deviceName: room.deviceName,
          cameraId: room.cameraId,
          label: room.label,
        });

        if (room.phoneConnected && room.broadcaster) {
          safeSend(room.broadcaster, { type: 'viewer:ready', code: room.code });
        }
        return;
      }

      if (type === 'phone:join') {
        if (!code) {
          safeSend(ws, { type: 'phone:rejected', message: '6 оронтой код буруу байна.' });
          return;
        }
        const room = rooms.get(code);
        if (!room || room.viewers.size === 0) {
          safeSend(ws, {
            type: 'phone:rejected',
            code,
            message:
              'Энэ 6 оронтой код компьютерийн дэлгэц дээрх идэвхтэй кодтой таарахгүй байна. Кодоо шалгаад дахин оролдоно уу.',
          });
          return;
        }
        if (room.broadcaster && room.broadcaster !== ws) {
          safeSend(room.broadcaster, { type: 'phone:replaced', code });
        }
        room.broadcaster = ws;
        room.phoneConnected = true;
        room.deviceName =
          typeof msg.deviceName === 'string' && msg.deviceName.trim()
            ? msg.deviceName.trim().slice(0, 48)
            : 'Гар утасны камер';
        room.createdAt = Date.now();
        joinedCode = code;
        role = 'phone';

        safeSend(ws, {
          type: 'phone:joined',
          code: room.code,
          cameraId: room.cameraId,
          label: room.label,
          viewersCount: room.viewers.size,
        });

        for (const viewer of room.viewers) {
          safeSend(viewer, {
            type: 'phone:connected',
            code: room.code,
            cameraId: room.cameraId,
            label: room.label,
            deviceName: room.deviceName,
          });
        }
        return;
      }

      if (!code || !rooms.has(code)) return;
      const room = rooms.get(code)!;

      if (type === 'webrtc:offer' || type === 'webrtc:ice' || type === 'video:frame') {
        if (role === 'phone') {
          for (const viewer of room.viewers) {
            safeSend(viewer, { ...msg, code });
          }
        } else if (role === 'viewer' && type === 'webrtc:ice') {
          safeSend(room.broadcaster, { ...msg, code });
        }
        return;
      }

      if (type === 'webrtc:answer' && role === 'viewer') {
        safeSend(room.broadcaster, { ...msg, code });
        return;
      }

      if (type === 'phone:stop' && role === 'phone') {
        room.phoneConnected = false;
        for (const viewer of room.viewers) {
          safeSend(viewer, { type: 'phone:disconnected', code });
        }
      }
    });

    ws.on('close', () => {
      if (!joinedCode || !rooms.has(joinedCode)) return;
      const room = rooms.get(joinedCode)!;
      if (role === 'phone' && room.broadcaster === ws) {
        room.broadcaster = null;
        room.phoneConnected = false;
        for (const viewer of room.viewers) {
          safeSend(viewer, { type: 'phone:disconnected', code: joinedCode });
        }
      } else if (role === 'viewer') {
        room.viewers.delete(ws);
        if (room.viewers.size === 0 && !room.phoneConnected) {
          rooms.delete(joinedCode);
        }
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SENTINEL AI server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
