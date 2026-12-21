import { GoogleGenAI } from '@google/genai';

interface ServerlessReq {
  method?: string;
  body?: unknown;
}

interface ServerlessRes {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => ServerlessRes;
  json: (payload: Record<string, unknown>) => void;
  end: () => void;
}

export default async function handler(req: ServerlessReq, res: ServerlessRes) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    res.status(500).json({
      error:
        'GEMINI_API_KEY тохируулагдаагүй байна. Deploy хийсэн платформын Environment Variables хэсэгт GEMINI_API_KEY нэмээд дахин deploy хийнэ үү.',
    });
    return;
  }

  let body: Record<string, unknown> = {};
  try {
    if (typeof req.body === 'string') {
      body = req.body.trim() ? (JSON.parse(req.body) as Record<string, unknown>) : {};
    } else if (req.body && typeof req.body === 'object') {
      body = req.body as Record<string, unknown>;
    }
  } catch {
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }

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

  const safetyGrounding = [
    '\nReference safety guidelines (do NOT quote technical IDs or jargon to staff):',
    '- An anomaly score is NOT a probability of theft and must never be used alone to accuse a person.',
    '- This system assists human review only; store staff must inspect the video clip before taking any action.',
    '- Pose keypoints are privacy-preserving (no facial biometrics stored), and occlusions or fast movement can trigger false alerts.',
  ].join('\n');

  const systemInstruction =
    [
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
      title: { type: 'string' },
      event_label: { type: 'string' },
      ai_summary: { type: 'string' },
      why_flagged: { type: 'string' },
      recommended_actions: { type: 'array', items: { type: 'string' } },
      disclaimer: { type: 'string' },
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

  const ai = new GoogleGenAI({ apiKey });

  try {
    const interaction = await ai.interactions.create({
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

    const report = {
      alert_id: alertId,
      title: String(parsed.title || 'SENTINEL AI — INCIDENT REPORT').slice(0, 120),
      event_label: String(
        parsed.event_label ||
          (lang === 'en' ? 'Suspicious Movement Detected' : 'Сэжигтэй хөдөлгөөн илэрлээ')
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
            ? 'This report is AI-generated for preliminary review only and does not confirm theft.'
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
      generated_at: new Date().toISOString(),
    };

    res.status(200).json({ ok: true, report });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('Vercel generate-report error:', msg);
    if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg)) {
      res.status(403).json({
        error:
          lang === 'en'
            ? 'Gemini API key is invalid or unauthorized.'
            : 'Gemini API түлхүүр буруу эсвэл эрхгүй байна.',
      });
      return;
    }
    res.status(502).json({
      error:
        lang === 'en'
          ? 'Failed to generate AI report. Please try again.'
          : 'AI тайлан үүсгэхэд алдаа гарлаа. Дахин оролдоно уу.',
    });
  }
}
