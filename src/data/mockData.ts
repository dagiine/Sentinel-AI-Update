import type { TrackedPoseFrame } from '../lib/poseEstimatorBrowser';

export type RiskLevel = 'Өндөр' | 'Дунд' | 'Бага';
export type ReviewStatus = 'Шалгах шаардлагатай' | 'Баталгаажсан' | 'Буруу анхааруулга';
type ClipSourceType = 'cctv_clip' | 'demo_clip' | 'unavailable';
export type PageKey = 'home' | 'dashboard' | 'monitoring' | 'alerts' | 'incident_details' | 'reports' | 'settings';

const MOVEMENT_PATTERNS = [
  'Гарын байрлал болон хөдөлгөөний дараалалд хэвийн бус өөрчлөлт ажиглагдсан.',
  'Биеийн хөдөлгөөний дараалалд анхаарал татахуйц хэв маяг илэрсэн.',
  'Хөдөлгөөний үргэлжлэх хугацаа болон байрлалын өөрчлөлтөд хэвийн бус шинж ажиглагдсан.',
  'PoseLift өгөгдлийн санд тодорхойлогдсон хэвийн бус хөдөлгөөний хэв маягтай төстэй байна.',
];

export interface TimelineEvent {
  time: string;
  event: string;
  score: number;
  risk: RiskLevel;
}

export interface CameraItem {
  camera_id: string;
  name: string;
  location: string;
  status: 'Онлайн' | 'Офлайн';
  motion_status: string;
  fps: number;
  resolution: string;
  last_frame_time: string;
  timeline: TimelineEvent[];
  docId?: string;
  sourceType?: 'rtsp' | 'webrtc' | 'usb';
  streamUrl?: string;
  isRegistered?: boolean;
}

export interface VideoClipItem {
  clip_id: string;
  poselift_clip_id?: string;
  camera_id: string;
  camera_location: string;
  source_type: ClipSourceType;
  video_url: string;
  snapshot_url?: string;
  live_frames?: string[];
  event_frame_index?: number;
  pre_seconds: number;
  post_seconds: number;
  event_offset_sec: number;
  duration_seconds: number;
  clip_window: string;
  event_timestamp: string;
  frame_poses?: Record<number, TrackedPoseFrame[]>;
  sample_fps?: number;
  flagged_person_ids?: string[];
  person_ai_pct_map?: Record<string, number>;
}

interface MovementFeatures {
  orientation_changes_count: number;
  hand_duration_sec: number;
  sequence_duration_sec: number;
  body_orientation_changes: string;
  hand_position_changes: string;
  movement_sequence: string;
  movement_duration: string;
}

interface ReviewHistoryEntry {
  reviewed_at: string;
  reviewed_by: string;
  status: ReviewStatus;
  notes: string;
}

export interface AlertItem {
  alert_id: string;
  timestamp: string;
  camera_id: string;
  camera_name?: string;
  camera_location: string;
  video_clip_id: string;
  ml_score: number;
  logistic_regression_score: number | null;
  random_forest_score: number | null;
  risk_level: RiskLevel;
  review_status: ReviewStatus;
  is_new: boolean;
  movement_summary: string;
  movement_features: MovementFeatures;
  genai_explanation: string;
  employee_notes: string;
  reviewed_at: string;
  review_history: ReviewHistoryEntry[];
  has_saved_clip?: boolean;
}

function buildComputedExplanation(
  orientationCount: number,
  handDurationSec: number,
  sequenceDurationSec: number,
  mlScore: number
): string {
  const scorePct = Math.round(mlScore * 100);
  return `${sequenceDurationSec.toFixed(1)} секундийн шинжилгээний цонхонд их биеийн чиглэл ${orientationCount} удаа өөрчлөгдөж, гарын байрлалын шилжилт ${handDurationSec.toFixed(1)} секунд үргэлжилсэн байна (загварын магадлал: ${scorePct}%). Бодит нөхцөл байдлыг ажилтан бичлэгээр шалгана уу.`;
}

export const INITIAL_CAMERAS: CameraItem[] = [
  {
    camera_id: 'CAM-01',
    name: 'CAM-01 — Үүд',
    location: 'Үүд',
    status: 'Онлайн',
    motion_status: 'Хэвийн',
    fps: 25,
    resolution: '1920x1080',
    last_frame_time: '2026-12-07 14:35:10',
    timeline: [
      { time: '14:10:05', event: 'Орох бүсийн хэвийн хөдөлгөөн', score: 0.21, risk: 'Бага' },
      { time: '14:24:41', event: 'Хаалга орчимд 1.8 сек түр зогссон', score: 0.34, risk: 'Бага' },
    ],
  },
  {
    camera_id: 'CAM-02',
    name: 'CAM-02 — Гол тавиур',
    location: 'Гол тавиур',
    status: 'Онлайн',
    motion_status: 'Анхааруулгатай',
    fps: 25,
    resolution: '1920x1080',
    last_frame_time: '2026-12-07 14:35:12',
    timeline: [
      { time: '14:22:18', event: MOVEMENT_PATTERNS[0], score: 0.89, risk: 'Өндөр' },
      { time: '13:52:19', event: MOVEMENT_PATTERNS[1], score: 0.72, risk: 'Дунд' },
    ],
  },
  {
    camera_id: 'CAM-03',
    name: 'CAM-03 — Касс',
    location: 'Касс',
    status: 'Онлайн',
    motion_status: 'Хэвийн',
    fps: 30,
    resolution: '2560x1440',
    last_frame_time: '2026-12-07 14:35:14',
    timeline: [{ time: '14:04:50', event: 'Касс орчмын хэвийн хөдөлгөөн', score: 0.28, risk: 'Бага' }],
  },
  {
    camera_id: 'CAM-04',
    name: 'CAM-04 — Агуулах',
    location: 'Агуулах',
    status: 'Офлайн',
    motion_status: 'Холболт тасарсан',
    fps: 0,
    resolution: '1920x1080',
    last_frame_time: '2026-12-07 12:10:44',
    timeline: [{ time: '11:40:05', event: 'Бөхийж босох хөдөлгөөн', score: 0.41, risk: 'Бага' }],
  },
];

export function formatNowTimestamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

export function createDemoReportAlerts(): AlertItem[] {
  const pad = (n: number) => String(n).padStart(2, '0');
  const formatDayOffset = (daysAgo: number, hh: number, mm: number, ss: number) => {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(hh)}:${pad(mm)}:${pad(ss)}`;
  };

  const specs: Array<{
    id: string;
    daysAgo: number;
    hh: number;
    mm: number;
    ss: number;
    camId: string;
    loc: string;
    score: number;
    risk: RiskLevel;
    status: ReviewStatus;
    patternIdx: number;
    turns: number;
    handSec: number;
    note: string;
  }> = [
    { id: 'INC-DEMO-101', daysAgo: 6, hh: 11, mm: 18, ss: 24, camId: 'CAM-01', loc: 'Үүд', score: 0.34, risk: 'Бага', status: 'Буруу анхааруулга', patternIdx: 2, turns: 1, handSec: 1.0, note: 'Буцаж эргэсэн хэвийн хөдөлгөөн.' },
    { id: 'INC-DEMO-102', daysAgo: 6, hh: 16, mm: 42, ss: 10, camId: 'CAM-02', loc: 'Гол тавиур', score: 0.87, risk: 'Өндөр', status: 'Баталгаажсан', patternIdx: 0, turns: 3, handSec: 2.5, note: 'Менежер шалгаж бүртгэсэн.' },
    { id: 'INC-DEMO-103', daysAgo: 5, hh: 10, mm: 27, ss: 51, camId: 'CAM-03', loc: 'Касс', score: 0.59, risk: 'Дунд', status: 'Буруу анхааруулга', patternIdx: 1, turns: 2, handSec: 1.6, note: 'Үнийн шошго шалгаж байсан хэвийн хөдөлгөөн.' },
    { id: 'INC-DEMO-104', daysAgo: 5, hh: 15, mm: 14, ss: 39, camId: 'CAM-02', loc: 'Гол тавиур', score: 0.84, risk: 'Өндөр', status: 'Баталгаажсан', patternIdx: 3, turns: 3, handSec: 2.3, note: 'Шалгаж баталгаажуулсан.' },
    { id: 'INC-DEMO-105', daysAgo: 5, hh: 19, mm: 50, ss: 12, camId: 'CAM-01', loc: 'Үүд', score: 0.42, risk: 'Бага', status: 'Буруу анхааруулга', patternIdx: 2, turns: 1, handSec: 1.1, note: 'Хэвийн үйлчлүүлэгч байсан.' },
    { id: 'INC-DEMO-106', daysAgo: 4, hh: 13, mm: 12, ss: 45, camId: 'CAM-02', loc: 'Гол тавиур', score: 0.91, risk: 'Өндөр', status: 'Баталгаажсан', patternIdx: 0, turns: 4, handSec: 2.6, note: 'Ээлжийн менежер бичлэгийг нягталж баталгаажуулсан.' },
    { id: 'INC-DEMO-107', daysAgo: 4, hh: 18, mm: 33, ss: 19, camId: 'CAM-03', loc: 'Касс', score: 0.68, risk: 'Дунд', status: 'Буруу анхааруулга', patternIdx: 1, turns: 2, handSec: 1.8, note: 'Хэвийн зорчих хөдөлгөөн байсан.' },
    { id: 'INC-DEMO-108', daysAgo: 3, hh: 9, mm: 45, ss: 30, camId: 'CAM-04', loc: 'Агуулах', score: 0.41, risk: 'Бага', status: 'Буруу анхааруулга', patternIdx: 2, turns: 1, handSec: 1.2, note: 'Хайрцаг өргөж тавьсан хэвийн хөдөлгөөн байсан.' },
    { id: 'INC-DEMO-109', daysAgo: 3, hh: 14, mm: 20, ss: 14, camId: 'CAM-02', loc: 'Гол тавиур', score: 0.88, risk: 'Өндөр', status: 'Баталгаажсан', patternIdx: 3, turns: 3, handSec: 2.4, note: 'Бичлэгээр нягталж бүртгэсэн.' },
    { id: 'INC-DEMO-110', daysAgo: 3, hh: 17, mm: 11, ss: 8, camId: 'CAM-01', loc: 'Үүд', score: 0.65, risk: 'Дунд', status: 'Шалгах шаардлагатай', patternIdx: 1, turns: 2, handSec: 1.7, note: '' },
    { id: 'INC-DEMO-111', daysAgo: 3, hh: 20, mm: 54, ss: 44, camId: 'CAM-02', loc: 'Гол тавиур', score: 0.83, risk: 'Өндөр', status: 'Баталгаажсан', patternIdx: 0, turns: 3, handSec: 2.2, note: 'Менежер шалгаж бүртгэсэн.' },
    { id: 'INC-DEMO-112', daysAgo: 2, hh: 12, mm: 8, ss: 27, camId: 'CAM-03', loc: 'Касс', score: 0.76, risk: 'Дунд', status: 'Баталгаажсан', patternIdx: 2, turns: 2, handSec: 2.0, note: 'Шалгаж баталгаажуулсан.' },
    { id: 'INC-DEMO-113', daysAgo: 2, hh: 16, mm: 29, ss: 53, camId: 'CAM-02', loc: 'Гол тавиур', score: 0.9, risk: 'Өндөр', status: 'Баталгаажсан', patternIdx: 0, turns: 3, handSec: 2.5, note: 'Ээлжийн менежер бичлэгийг нягталж баталгаажуулсан.' },
    { id: 'INC-DEMO-114', daysAgo: 2, hh: 19, mm: 15, ss: 5, camId: 'CAM-01', loc: 'Үүд', score: 0.37, risk: 'Бага', status: 'Буруу анхааруулга', patternIdx: 2, turns: 1, handSec: 1.1, note: 'Хэвийн үйлчлүүлэгч байсан.' },
    { id: 'INC-DEMO-115', daysAgo: 1, hh: 11, mm: 36, ss: 18, camId: 'CAM-02', loc: 'Гол тавиур', score: 0.86, risk: 'Өндөр', status: 'Баталгаажсан', patternIdx: 3, turns: 3, handSec: 2.3, note: 'Бичлэгээр нягталж бүртгэсэн.' },
    { id: 'INC-DEMO-116', daysAgo: 1, hh: 15, mm: 48, ss: 42, camId: 'CAM-03', loc: 'Касс', score: 0.71, risk: 'Дунд', status: 'Шалгах шаардлагатай', patternIdx: 1, turns: 2, handSec: 1.9, note: '' },
    { id: 'INC-DEMO-117', daysAgo: 1, hh: 18, mm: 22, ss: 11, camId: 'CAM-02', loc: 'Гол тавиур', score: 0.92, risk: 'Өндөр', status: 'Баталгаажсан', patternIdx: 0, turns: 4, handSec: 2.6, note: 'Шалгаж баталгаажуулсан.' },
    { id: 'INC-DEMO-118', daysAgo: 0, hh: 9, mm: 40, ss: 15, camId: 'CAM-01', loc: 'Үүд', score: 0.63, risk: 'Дунд', status: 'Буруу анхааруулга', patternIdx: 1, turns: 2, handSec: 1.5, note: 'Хэвийн зорчих хөдөлгөөн байсан.' },
  ];

  return specs.map((s) => {
    const ts = formatDayOffset(s.daysAgo, s.hh, s.mm, s.ss);
    return {
      alert_id: s.id,
      timestamp: ts,
      camera_id: s.camId,
      camera_name: `${s.camId} — ${s.loc}`,
      camera_location: s.loc,
      video_clip_id: '',
      ml_score: s.score,
      logistic_regression_score: Number(Math.max(0.1, s.score - 0.04).toFixed(2)),
      random_forest_score: Number(Math.min(0.99, s.score + 0.03).toFixed(2)),
      risk_level: s.risk,
      review_status: s.status,
      is_new: s.status === 'Шалгах шаардлагатай',
      movement_summary: MOVEMENT_PATTERNS[s.patternIdx],
      movement_features: {
        orientation_changes_count: s.turns,
        hand_duration_sec: s.handSec,
        sequence_duration_sec: 3.0,
        body_orientation_changes: `Их бие ${s.turns} удаа чиглэл сольсон`,
        hand_position_changes: `Гарын байрлалын шилжилт ${s.handSec.toFixed(1)} сек үргэлжилсэн`,
        movement_sequence: 'Орсон → Шалгагдсан цонх → Гарсан',
        movement_duration: '3.0 секунд',
      },
      genai_explanation: buildComputedExplanation(s.turns, s.handSec, 3.0, s.score),
      employee_notes: s.note,
      reviewed_at: s.note ? ts : '',
      review_history: s.note
        ? [
            {
              reviewed_at: ts,
              reviewed_by: 'Ээлжийн менежер',
              status: s.status,
              notes: s.note,
            },
          ]
        : [],
    };
  });
}

