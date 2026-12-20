import 'dotenv/config';
import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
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

  // 2.5. Сонголттой Python FastAPI proxy (/api/python/* -> PYTHON_BACKEND_URL)
  // Локал орчинд `uvicorn backend.server:app --port 8000` ажиллаж байгаа үед ижил домэйноос дуудаж болно.
  const pythonBackendBase = (process.env.PYTHON_BACKEND_URL || 'http://127.0.0.1:8000').replace(
    /\/+$/,
    ''
  );
  app.use('/api/python', async (req, res) => {
    const safePath = req.url.startsWith('/') ? req.url : `/${req.url}`;
    if (safePath.includes('..') || /^\/+https?:/i.test(safePath)) {
      res.status(400).json({ error: 'Invalid proxy path.' });
      return;
    }
    try {
      const targetUrl = `${pythonBackendBase}${safePath}`;
      const method = req.method.toUpperCase();
      const hasBody = method !== 'GET' && method !== 'HEAD';
      const upstream = await fetch(targetUrl, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: hasBody ? JSON.stringify(req.body ?? {}) : undefined,
      });
      const text = await upstream.text();
      res.status(upstream.status);
      const ct = upstream.headers.get('content-type');
      if (ct) res.setHeader('Content-Type', ct);
      res.send(text);
    } catch {
      res.status(503).json({
        error: 'Python backend ажиллаагүй байна.',
        hint: 'uvicorn backend.server:app --reload --port 8000',
      });
    }
  });

  // 2.55. PoseLift RAG мэдлэгийн сан ба судалгааны метрик (solongo-b/PoseLift-Research/backend-аас нэгтгэсэн)
  interface KnowledgeDoc {
    id: string;
    source: string;
    keywords: string;
    text: string;
  }

  let cachedKbDocs: KnowledgeDoc[] | null = null;
  const loadKnowledgeDocs = (): KnowledgeDoc[] => {
    if (cachedKbDocs) return cachedKbDocs;
    try {
      const kbPath = path.join(process.cwd(), 'backend', 'knowledge_base', 'documents.json');
      const raw = fs.readFileSync(kbPath, 'utf-8');
      const parsed = JSON.parse(raw);
      cachedKbDocs = Array.isArray(parsed) ? parsed : [];
    } catch {
      cachedKbDocs = [];
    }
    return cachedKbDocs;
  };

  const loadEvalSummary = (): Record<string, unknown> | null => {
    try {
      const sumPath = path.join(process.cwd(), 'backend', 'evaluation', 'summary.json');
      return JSON.parse(fs.readFileSync(sumPath, 'utf-8'));
    } catch {
      return null;
    }
  };

  const charNgrams = (input: string, low = 2, high = 4): Map<string, number> => {
    const norm = input.toLowerCase().replace(/\s+/g, ' ').trim();
    const map = new Map<string, number>();
    for (let n = low; n <= high; n++) {
      for (let i = 0; i <= norm.length - n; i++) {
        const g = norm.slice(i, i + n);
        map.set(g, (map.get(g) ?? 0) + 1);
      }
    }
    return map;
  };

  const cosineMap = (a: Map<string, number>, b: Map<string, number>): number => {
    if (a.size === 0 || b.size === 0) return 0;
    let dot = 0;
    let na = 0;
    let nb = 0;
    a.forEach((v, k) => {
      na += v * v;
      const bv = b.get(k);
      if (bv) dot += v * bv;
    });
    b.forEach((v) => {
      nb += v * v;
    });
    return na > 0 && nb > 0 ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
  };

  const retrieveKnowledge = (question: string, limit = 4) => {
    const q = question.trim();
    if (!q) return [];
    const docs = loadKnowledgeDocs();
    const qVec = charNgrams(q);
    return docs
      .map((d) => ({
        ...d,
        score: Number(cosineMap(qVec, charNgrams(`${d.keywords} ${d.text}`)).toFixed(4)),
      }))
      .filter((d) => d.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  };

  app.get('/api/research/metrics', (_req, res) => {
    res.json({
      positive_class: 'Normal',
      evaluation: 'offline academic; original scoring pipeline with Gaussian smoothing',
      note: 'PR-AUC Normal нь accuracy биш; хэвийн ангийг эерэг (positive class) гэж үзсэн үнэлгээ.',
      dataset: {
        train_json: 104,
        train_segments: 11268,
        test_json: 47,
        test_segments: 2942,
        evaluated_frames: 4846,
        normal_frames: 3312,
        abnormal_frames: 1534,
        pose_coverage_pct: 76.78,
        segment_length: 24,
        keypoints: 18,
      },
      models: [
        {
          model: 'STG-NF (Dec04_1858)',
          dataset: 'PoseLift test',
          frames: 4846,
          roc_auc: 0.665784,
          pr_auc_normal: 0.840014,
          eer: 0.378096,
          details: '8 epoch · 1321.2s · train stride 6 · test stride 1',
        },
        {
          model: 'Isolation Forest',
          dataset: 'PoseLift test',
          frames: 4846,
          roc_auc: 0.654435,
          pr_auc_normal: 0.829356,
          eer: 0.411995,
          details: '12 features · 200 trees · seed 42',
        },
      ],
      knowledge_documents: loadKnowledgeDocs().length,
      rag_evaluation: loadEvalSummary(),
    });
  });

  app.post('/api/research/retrieve', (req, res) => {
    const raw = (req.body as Record<string, unknown> | undefined)?.question;
    const question = String(raw ?? '').trim().slice(0, 600);
    if (!question) {
      res.status(400).json({ error: 'Хайх асуулт эсвэл түлхүүр үг оруулна уу.' });
      return;
    }
    res.json({ sources: retrieveKnowledge(question, 4) });
  });

  // 2.6. Gemini API ашиглан STG-NF илрүүлэлтээс AI тайлан үүсгэх endpoint
  const getGeminiClient = () => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) return null;
    return new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  };

  app.post('/api/generate-report', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(500).json({
        error: 'GEMINI_API_KEY тохируулагдаагүй байна. Settings > Secrets хэсэгт түлхүүрээ шалгана уу.',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const lang = body.language === 'en' ? 'en' : 'mn';
    const alertId = String(body.alert_id || 'INC-UNKNOWN').trim().slice(0, 32);
    const cameraId = String(body.camera_id || '').trim().slice(0, 32);
    const date = String(body.date || '').trim().slice(0, 16);
    const time = String(body.time || '').trim().slice(0, 16);
    const anomalyScoreRaw = Number(body.anomaly_score);
    const eventDurationRaw = Number(body.event_duration);

    if (!cameraId || !date || !time || !Number.isFinite(anomalyScoreRaw)) {
      res.status(400).json({
        error:
          lang === 'en'
            ? 'Missing required detection fields (camera_id, date, time, anomaly_score).'
            : 'Илрүүлэлтийн үндсэн мэдээлэл (camera_id, date, time, anomaly_score) дутуу байна.',
      });
      return;
    }

    const anomalyScore = Math.max(0, Math.min(1, Number(anomalyScoreRaw.toFixed(4))));
    const eventDuration = Number.isFinite(eventDurationRaw)
      ? Math.max(0, Math.min(600, Math.round(eventDurationRaw)))
      : 10;

    const riskLevel = String(body.risk_level || 'Medium').trim().slice(0, 24);
    const status = String(body.status || 'Pending Review').trim().slice(0, 40);
    const cameraLocation = String(body.camera_location || '').trim().slice(0, 80);
    const movementSummary = String(body.movement_summary || '').trim().slice(0, 320);
    const employeeNotes = String(body.employee_notes || '').trim().slice(0, 400);
    const orientationChanges = Number.isFinite(Number(body.orientation_changes_count))
      ? Math.max(0, Math.min(200, Math.round(Number(body.orientation_changes_count))))
      : undefined;
    const handDurationSec = Number.isFinite(Number(body.hand_duration_sec))
      ? Math.max(0, Math.min(120, Number(Number(body.hand_duration_sec).toFixed(1))))
      : undefined;

    const detectionPayload = {
      alert_id: alertId,
      camera_id: cameraId,
      ...(cameraLocation ? { camera_location: cameraLocation } : {}),
      date,
      time,
      anomaly_score: anomalyScore,
      risk_level: riskLevel,
      event_duration: eventDuration,
      status,
      ...(movementSummary ? { movement_summary: movementSummary } : {}),
      ...(orientationChanges !== undefined ? { orientation_changes_count: orientationChanges } : {}),
      ...(handDurationSec !== undefined ? { hand_duration_sec: handDurationSec } : {}),
      ...(employeeNotes ? { staff_notes: employeeNotes } : {}),
    };

    const outputLanguageRule =
      lang === 'en'
        ? 'Write all JSON text values in simple, everyday English that any store worker can understand in 10 seconds. Use "suspicious movement" instead of "unusual movement". Avoid technical AI jargon.'
        : 'Бүх JSON текст талбарыг (title-аас бусад) хэн ч уншаад шууд ойлгох энгийн, товч, найрсаг Монгол хэлээр бич. "ер бусын" эсвэл "хэвийн бус" гэсэн үг бүү хэрэглэ — оронд нь заавал "сэжигтэй" / "сэжигтэй хөдөлгөөн" гэж бич. "гажуудлын оноо", "STG-NF загвар", "стандарт үзүүлэлтүүд", "траектор" гэх мэт хүнд техникийн үг бүү хэрэглэ. Хулгайг батлагдсан гэж бүү бич.';

    const safetyDocs = loadKnowledgeDocs().filter(
      (d) => d.id === 'safety' || d.id === 'limitations'
    );
    const safetyGrounding =
      safetyDocs.length > 0
        ? `\nReference safety guidelines (do NOT quote technical IDs or jargon to staff):\n${safetyDocs
            .map((d) => `- ${d.text}`)
            .join('\n')}`
        : '';

    const systemInstruction = [
      'You are a helpful store safety assistant for Sentinel AI.',
      'Turn camera alert details into a very simple, easy-to-read summary for everyday store staff.',
      'Strict rules:',
      '- Use short, plain, natural sentences that anyone can understand immediately.',
      '- Use the word "сэжигтэй" ("suspicious") instead of "ер бусын" / "unusual" / "abnormal".',
      '- Do NOT use technical AI/ML jargon (avoid terms like STG-NF, anomaly score, trajectory, inference). Express confidence simply as a percentage (e.g. 89%).',
      '- In ai_summary: write 2 short sentences stating the date, time, camera ID, and that suspicious movement was noticed.',
      '- In why_flagged: write 1 simple sentence explaining why the system asked staff to double-check.',
      '- In recommended_actions: give 3 short, polite, easy-to-follow action steps (no accusations).',
      '- NEVER claim theft is confirmed or accuse any person.',
      '- In disclaimer: write 1 short gentle sentence saying this is only a preliminary AI note and a person must check the video first.',
      outputLanguageRule,
    ].join('\n') + safetyGrounding;

    const userPrompt = [
      'Create a simple, easy-to-understand incident summary from this camera alert data:',
      '- Keep it brief and friendly.',
      '- Say "сэжигтэй хөдөлгөөн" ("suspicious movement") instead of "ер бусын" / "unusual".',
      '- Include date, time, and camera ID in ai_summary.',
      '- Suggest 3 practical steps for store staff.',
      '- Do not claim theft is confirmed.',
      JSON.stringify(detectionPayload, null, 2),
    ].join('\n');

    const reportSchema = {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short report heading, e.g. SENTINEL AI — INCIDENT REPORT' },
        event_label: {
          type: 'string',
          description: 'Simple short headline (3-6 words), e.g. Сэжигтэй хөдөлгөөн илэрлээ / Suspicious Movement Detected',
        },
        ai_summary: {
          type: 'string',
          description: '2 short plain sentences including date, time, and camera ID using suspicious movement wording and zero technical jargon.',
        },
        why_flagged: {
          type: 'string',
          description: '1 simple sentence explaining why staff should check the clip.',
        },
        recommended_actions: {
          type: 'array',
          items: { type: 'string' },
          description: '3 short, plain, practical steps for staff.',
        },
        disclaimer: {
          type: 'string',
          description: '1 short sentence stating this is a preliminary AI note and theft is not confirmed.',
        },
      },
      required: [
        'title',
        'event_label',
        'ai_summary',
        'why_flagged',
        'recommended_actions',
        'disclaimer',
      ],
    };

    const callGemini = async () => {
      let lastErr: unknown;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          return await ai.interactions.create({
            model: 'gemini-helium',
            input: userPrompt,
            system_instruction: systemInstruction,
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: reportSchema,
            },
          });
        } catch (err) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : String(err);
          const transient = /429|500|503|UNAVAILABLE|overloaded|timeout/i.test(msg);
          if (!transient || attempt === 1) throw err;
          await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        }
      }
      throw lastErr;
    };

    try {
      const interaction = await callGemini();
      const rawText = interaction.output_text?.trim() || '';
      if (!rawText) {
        res.status(502).json({
          error:
            lang === 'en'
              ? 'Gemini returned an empty response. Please try again.'
              : 'Gemini хоосон хариу буцаалаа. Дахин оролдоно уу.',
        });
        return;
      }

      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();

      const parsed = JSON.parse(cleaned) as Record<string, unknown>;
      const actions = Array.isArray(parsed.recommended_actions)
        ? parsed.recommended_actions
            .map((x) => String(x || '').trim())
            .filter(Boolean)
            .slice(0, 6)
        : [];

      const nowIso = new Date().toISOString();
      const report = {
        alert_id: alertId,
        title: String(parsed.title || 'SENTINEL AI — INCIDENT REPORT').slice(0, 120),
        event_label: String(
          parsed.event_label ||
            (lang === 'en' ? 'Abnormal Movement Detected' : 'Хэвийн бус хөдөлгөөн илэрсэн')
        ).slice(0, 120),
        ai_summary: String(parsed.ai_summary || '').slice(0, 1200),
        why_flagged: String(parsed.why_flagged || '').slice(0, 600),
        recommended_actions:
          actions.length > 0
            ? actions
            : lang === 'en'
              ? [
                  'Review the associated camera clip.',
                  'Verify the event with shift staff.',
                  'Log the final review outcome in the system.',
                ]
              : [
                  'Холбогдох камерын бичлэгийг шалгах.',
                  'Үйл явдлыг ажилтнаар баталгаажуулах.',
                  'Шалгалтын үр дүнг системд бүртгэх.',
                ],
        disclaimer: String(
          parsed.disclaimer ||
            (lang === 'en'
              ? 'This report is AI-generated by Gemini API for preliminary review only and does not confirm theft.'
              : 'Энэхүү тайланг Gemini API ашиглан автоматаар үүсгэсэн бөгөөд хулгайг баталгаажуулсан баримт биш. Ажилтан бичлэгийг нягтална.')
        ).slice(0, 400),
        detection: {
          alert_id: alertId,
          camera_id: cameraId,
          camera_location: cameraLocation,
          date,
          time,
          anomaly_score: anomalyScore,
          risk_level: riskLevel,
          event_duration: eventDuration,
          status,
        },
        language: lang,
        model: 'gemini-helium',
        generated_at: nowIso,
      };

      res.json({ ok: true, report });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Gemini generate-report error:', msg);
      if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg)) {
        res.status(403).json({
          error:
            lang === 'en'
              ? 'Gemini API key is invalid or unauthorized. Please check Settings > Secrets.'
              : 'Gemini API түлхүүр буруу эсвэл эрхгүй байна. Settings > Secrets хэсгийг шалгана уу.',
        });
        return;
      }
      if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
        res.status(429).json({
          error:
            lang === 'en'
              ? 'Gemini API rate limit or quota reached. Please try again shortly.'
              : 'Gemini API квот эсвэл хандалтын хязгаарт хүрсэн байна. Түр хүлээгээд дахин оролдоно уу.',
        });
        return;
      }
      res.status(502).json({
        error:
          lang === 'en'
            ? `Failed to generate AI report: ${msg}`
            : `AI тайлан үүсгэх үед алдаа гарлаа: ${msg}`,
      });
    }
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

      if (type === 'viewer:ping' && role === 'viewer' && code && rooms.has(code)) {
        const room = rooms.get(code)!;
        room.createdAt = Date.now();
        safeSend(ws, { type: 'viewer:pong', code });
        return;
      }

      if (type === 'phone:join') {
        if (!code) {
          safeSend(ws, { type: 'phone:rejected', message: '6 оронтой код буруу байна.' });
          return;
        }
        const room = rooms.get(code);
        if (!room) {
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
