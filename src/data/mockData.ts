import { ALERT_POSELIFT_SEQUENCE_IDS } from './poseliftTestClips';

export type RiskLevel = 'Өндөр' | 'Дунд' | 'Бага';
export type ReviewStatus = 'Шалгах шаардлагатай' | 'Баталгаажсан' | 'Буруу анхааруулга';
export type ClipSourceType = 'cctv_clip' | 'demo_clip' | 'unavailable';
export type PageKey = 'home' | 'dashboard' | 'monitoring' | 'alerts' | 'incident_details' | 'reports' | 'settings';

export const ALERT_DISCLAIMER =
  'AI-ийн илрүүлэлт нь урьдчилсан дохио бөгөөд эцсийн дүгнэлт биш. Ажилтан бичлэгийг шалгана.';

export const MOVEMENT_PATTERNS = [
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
}

export interface MovementFeatures {
  orientation_changes_count: number;
  hand_duration_sec: number;
  sequence_duration_sec: number;
  body_orientation_changes: string;
  hand_position_changes: string;
  movement_sequence: string;
  movement_duration: string;
}

export interface ReviewHistoryEntry {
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

export const INITIAL_VIDEO_CLIPS: Record<string, VideoClipItem> = {
  'CLIP-CAM02-114': {
    clip_id: 'CLIP-CAM02-114',
    poselift_clip_id: '01_0242',
    camera_id: 'CAM-02',
    camera_location: 'Гол тавиур',
    source_type: 'demo_clip',
    video_url: '',
    pre_seconds: 5,
    post_seconds: 5,
    event_offset_sec: 5.0,
    duration_seconds: 13.0,
    clip_window: 'PoseLift Test 01_0242 · 14:22:13 – 14:22:26 (-5с өмнө / +5с дараа)',
    event_timestamp: '2026-12-07 14:22:18',
  },
  'CLIP-CAM02-113': {
    clip_id: 'CLIP-CAM02-113',
    poselift_clip_id: '04_0213',
    camera_id: 'CAM-02',
    camera_location: 'Гол тавиур',
    source_type: 'demo_clip',
    video_url: '',
    pre_seconds: 5,
    post_seconds: 5,
    event_offset_sec: 5.0,
    duration_seconds: 13.0,
    clip_window: 'PoseLift Test 04_0213 · 13:52:14 – 13:52:27 (-5с өмнө / +5с дараа)',
    event_timestamp: '2026-12-07 13:52:19',
  },
  'CLIP-CAM04-112': {
    clip_id: 'CLIP-CAM04-112',
    poselift_clip_id: '04_0237',
    camera_id: 'CAM-04',
    camera_location: 'Барааны өрөө',
    source_type: 'unavailable',
    video_url: '',
    pre_seconds: 5,
    post_seconds: 5,
    event_offset_sec: 5.0,
    duration_seconds: 0.0,
    clip_window: 'Бичлэгийн эх үүсвэр холбогдоогүй (CAM-04 холболт тасарсан)',
    event_timestamp: '2026-12-07 11:40:05',
  },
  'CLIP-CAM02-111': {
    clip_id: 'CLIP-CAM02-111',
    poselift_clip_id: '05_0228',
    camera_id: 'CAM-02',
    camera_location: 'Гол тавиур',
    source_type: 'demo_clip',
    video_url: '',
    pre_seconds: 5,
    post_seconds: 5,
    event_offset_sec: 5.0,
    duration_seconds: 13.0,
    clip_window: 'PoseLift Test 05_0228 · 09:15:37 – 09:15:50 (-5с өмнө / +5с дараа)',
    event_timestamp: '2026-12-07 09:15:42',
  },
  'CLIP-CAM03-110': {
    clip_id: 'CLIP-CAM03-110',
    poselift_clip_id: '03_0260',
    camera_id: 'CAM-03',
    camera_location: 'Кассны хэсэг',
    source_type: 'demo_clip',
    video_url: '',
    pre_seconds: 5,
    post_seconds: 5,
    event_offset_sec: 5.0,
    duration_seconds: 13.0,
    clip_window: 'PoseLift Test 03_0260 · 19:48:25 – 19:48:38 (-5с өмнө / +5с дараа)',
    event_timestamp: '2026-12-06 19:48:30',
  },
  'CLIP-CAM01-109': {
    clip_id: 'CLIP-CAM01-109',
    poselift_clip_id: '01_0245',
    camera_id: 'CAM-01',
    camera_location: 'Үүдний хэсэг',
    source_type: 'demo_clip',
    video_url: '',
    pre_seconds: 5,
    post_seconds: 5,
    event_offset_sec: 5.0,
    duration_seconds: 13.0,
    clip_window: 'PoseLift Test 01_0245 · 17:11:03 – 17:11:16 (-5с өмнө / +5с дараа)',
    event_timestamp: '2026-12-06 17:11:08',
  },
  'CLIP-CAM02-108': {
    clip_id: 'CLIP-CAM02-108',
    poselift_clip_id: '06_0279',
    camera_id: 'CAM-02',
    camera_location: 'Гол тавиур',
    source_type: 'demo_clip',
    video_url: '',
    pre_seconds: 5,
    post_seconds: 5,
    event_offset_sec: 5.0,
    duration_seconds: 13.0,
    clip_window: 'PoseLift Test 06_0279 · 14:05:46 – 14:05:59 (-5с өмнө / +5с дараа)',
    event_timestamp: '2026-12-06 14:05:51',
  },
  'CLIP-CAM03-107': {
    clip_id: 'CLIP-CAM03-107',
    poselift_clip_id: '03_0247',
    camera_id: 'CAM-03',
    camera_location: 'Кассны хэсэг',
    source_type: 'demo_clip',
    video_url: '',
    pre_seconds: 5,
    post_seconds: 5,
    event_offset_sec: 5.0,
    duration_seconds: 13.0,
    clip_window: 'PoseLift Test 03_0247 · 20:33:09 – 20:33:22 (-5с өмнө / +5с дараа)',
    event_timestamp: '2026-12-05 20:33:14',
  },
  'CLIP-CAM02-106': {
    clip_id: 'CLIP-CAM02-106',
    poselift_clip_id: '04_0302',
    camera_id: 'CAM-02',
    camera_location: 'Гол тавиур',
    source_type: 'demo_clip',
    video_url: '',
    pre_seconds: 5,
    post_seconds: 5,
    event_offset_sec: 5.0,
    duration_seconds: 13.0,
    clip_window: 'PoseLift Test 04_0302 · 16:28:42 – 16:28:55 (-5с өмнө / +5с дараа)',
    event_timestamp: '2026-12-05 16:28:47',
  },
  'CLIP-CAM02-105': {
    clip_id: 'CLIP-CAM02-105',
    poselift_clip_id: '04_0237',
    camera_id: 'CAM-02',
    camera_location: 'Гол тавиур',
    source_type: 'demo_clip',
    video_url: '',
    pre_seconds: 5,
    post_seconds: 5,
    event_offset_sec: 5.0,
    duration_seconds: 13.0,
    clip_window: 'PoseLift Test 04_0237 · 18:11:58 – 18:12:11 (-5с өмнө / +5с дараа)',
    event_timestamp: '2026-12-04 18:12:03',
  },
  'CLIP-CAM02-104': {
    clip_id: 'CLIP-CAM02-104',
    poselift_clip_id: '03_0248',
    camera_id: 'CAM-02',
    camera_location: 'Гол тавиур',
    source_type: 'demo_clip',
    video_url: '',
    pre_seconds: 5,
    post_seconds: 5,
    event_offset_sec: 5.0,
    duration_seconds: 13.0,
    clip_window: 'PoseLift Test 03_0248 · 15:40:24 – 15:40:37 (-5с өмнө / +5с дараа)',
    event_timestamp: '2026-12-03 15:40:29',
  },
  'CLIP-CAM01-103': {
    clip_id: 'CLIP-CAM01-103',
    poselift_clip_id: '03_0247',
    camera_id: 'CAM-01',
    camera_location: 'Үүдний хэсэг',
    source_type: 'demo_clip',
    video_url: '',
    pre_seconds: 5,
    post_seconds: 5,
    event_offset_sec: 5.0,
    duration_seconds: 13.0,
    clip_window: 'PoseLift Test 03_0247 · 12:19:39 – 12:19:52 (-5с өмнө / +5с дараа)',
    event_timestamp: '2026-12-02 12:19:44',
  },
};

export const INITIAL_ALERTS: AlertItem[] = [
  {
    alert_id: 'INC-2026-114',
    timestamp: '2026-12-07 14:22:18',
    camera_id: 'CAM-02',
    camera_location: 'Гол тавиур',
    video_clip_id: 'CLIP-CAM02-114',
    ml_score: 0.89,
    logistic_regression_score: 0.84,
    random_forest_score: 0.92,
    risk_level: 'Өндөр',
    review_status: 'Шалгах шаардлагатай',
    is_new: true,
    movement_summary: MOVEMENT_PATTERNS[0],
    movement_features: {
      orientation_changes_count: 3,
      hand_duration_sec: 2.4,
      sequence_duration_sec: 3.0,
      body_orientation_changes: 'Мөр ба их биеийн чиглэл 3.0 сек цонхонд 3 удаа (~140°) өөрчлөгдсөн',
      hand_position_changes: 'Гарын цэгийн өндөр болон их биетэй харьцах зай 2.4 сек хугацаанд огцом шилжсэн',
      movement_sequence: 'Зогсолт → Толгой/мөр эргүүлэлт → Гар сунгалт → Буцаан таталт',
      movement_duration: '3.0 секунд (90 кадр)',
    },
    genai_explanation: buildComputedExplanation(3, 2.4, 3.0, 0.89),
    employee_notes: '',
    reviewed_at: '',
    review_history: [],
  },
  {
    alert_id: 'INC-2026-113',
    timestamp: '2026-12-07 13:52:19',
    camera_id: 'CAM-02',
    camera_location: 'Гол тавиур',
    video_clip_id: 'CLIP-CAM02-113',
    ml_score: 0.72,
    logistic_regression_score: 0.68,
    random_forest_score: 0.75,
    risk_level: 'Дунд',
    review_status: 'Шалгах шаардлагатай',
    is_new: false,
    movement_summary: MOVEMENT_PATTERNS[1],
    movement_features: {
      orientation_changes_count: 2,
      hand_duration_sec: 1.9,
      sequence_duration_sec: 3.0,
      body_orientation_changes: 'Их биеийн дээд хэсгийн өнцөг 2 удаа (~95°) өөрчлөгдсөн',
      hand_position_changes: 'Хоёр гарын байрлалд 1.9 сек хугацаанд давтагдсан хэлбэлзэл илэрсэн',
      movement_sequence: 'Удаан шилжилт → Зогсолт → Мөр эргүүлэлт → Гар таталт',
      movement_duration: '3.0 секунд',
    },
    genai_explanation: buildComputedExplanation(2, 1.9, 3.0, 0.72),
    employee_notes: '',
    reviewed_at: '',
    review_history: [],
  },
  {
    alert_id: 'INC-2026-112',
    timestamp: '2026-12-07 11:40:05',
    camera_id: 'CAM-04',
    camera_location: 'Барааны өрөө',
    video_clip_id: 'CLIP-CAM04-112',
    ml_score: 0.41,
    logistic_regression_score: 0.39,
    random_forest_score: 0.43,
    risk_level: 'Бага',
    review_status: 'Буруу анхааруулга',
    is_new: false,
    movement_summary: MOVEMENT_PATTERNS[2],
    movement_features: {
      orientation_changes_count: 1,
      hand_duration_sec: 1.2,
      sequence_duration_sec: 3.0,
      body_orientation_changes: 'Босоо тэнхлэгийн бөхийлт 1 удаа (~55°) бүртгэгдсэн',
      hand_position_changes: 'Хоёр бугуйн цэг 1.2 сек хугацаанд доод түвшинд зэрэг бууж өргөгдсөн',
      movement_sequence: 'Зогсолт → Бөхийх → Босох → Алхалт',
      movement_duration: '3.0 секунд',
    },
    genai_explanation: buildComputedExplanation(1, 1.2, 3.0, 0.41),
    employee_notes: 'Хайрцаг өргөж тавьсан хэвийн хөдөлгөөн байсан.',
    reviewed_at: '2026-12-07 11:46:12',
    review_history: [
      {
        reviewed_at: '2026-12-07 11:46:12',
        reviewed_by: 'Ээлжийн менежер',
        status: 'Буруу анхааруулга',
        notes: 'Хайрцаг өргөж тавьсан хэвийн хөдөлгөөн байсан.',
      },
    ],
  },
  {
    alert_id: 'INC-2026-111',
    timestamp: '2026-12-07 09:15:42',
    camera_id: 'CAM-02',
    camera_location: 'Гол тавиур',
    video_clip_id: 'CLIP-CAM02-111',
    ml_score: 0.86,
    logistic_regression_score: 0.81,
    random_forest_score: 0.89,
    risk_level: 'Өндөр',
    review_status: 'Баталгаажсан',
    is_new: false,
    movement_summary: MOVEMENT_PATTERNS[3],
    movement_features: {
      orientation_changes_count: 3,
      hand_duration_sec: 2.2,
      sequence_duration_sec: 3.0,
      body_orientation_changes: 'Мөр болон толгойн чиглэл 3 удаа (~155°) солигдсон',
      hand_position_changes: 'Бугуй болон тохойн өнцөг 2.2 сек хугацаанд огцом хумигдсан',
      movement_sequence: 'Зогсолт → Толгой эргүүлэлт → Гар сунгалт → Огцом таталт',
      movement_duration: '3.0 секунд',
    },
    genai_explanation: buildComputedExplanation(3, 2.2, 3.0, 0.86),
    employee_notes: 'Ээлжийн менежер бичлэгийг нягталж баталгаажуулсан.',
    reviewed_at: '2026-12-07 09:24:10',
    review_history: [
      {
        reviewed_at: '2026-12-07 09:24:10',
        reviewed_by: 'Ээлжийн менежер',
        status: 'Баталгаажсан',
        notes: 'Ээлжийн менежер бичлэгийг нягталж баталгаажуулсан.',
      },
    ],
  },
  {
    alert_id: 'INC-2026-110',
    timestamp: '2026-12-06 19:48:30',
    camera_id: 'CAM-03',
    camera_location: 'Кассны хэсэг',
    video_clip_id: 'CLIP-CAM03-110',
    ml_score: 0.78,
    logistic_regression_score: 0.74,
    random_forest_score: 0.81,
    risk_level: 'Дунд',
    review_status: 'Баталгаажсан',
    is_new: false,
    movement_summary: MOVEMENT_PATTERNS[2],
    movement_features: {
      orientation_changes_count: 2,
      hand_duration_sec: 2.1,
      sequence_duration_sec: 3.0,
      body_orientation_changes: 'Их биеийн тэнхлэг 115° эргэсэн (2 удаа)',
      hand_position_changes: 'Гарын хөдөлгөөний үргэлжлэх хугацаа 2.1 сек болж өөрчлөгдсөн',
      movement_sequence: 'Зогсолт → Эргэлт → Гарын байрлалын шилжилт',
      movement_duration: '3.0 секунд',
    },
    genai_explanation: buildComputedExplanation(2, 2.1, 3.0, 0.78),
    employee_notes: 'Бичлэгээр нягталж бүртгэсэн.',
    reviewed_at: '2026-12-06 19:55:02',
    review_history: [
      {
        reviewed_at: '2026-12-06 19:55:02',
        reviewed_by: 'Ээлжийн менежер',
        status: 'Баталгаажсан',
        notes: 'Бичлэгээр нягталж бүртгэсэн.',
      },
    ],
  },
  {
    alert_id: 'INC-2026-109',
    timestamp: '2026-12-06 17:11:08',
    camera_id: 'CAM-01',
    camera_location: 'Үүдний хэсэг',
    video_clip_id: 'CLIP-CAM01-109',
    ml_score: 0.64,
    logistic_regression_score: 0.6,
    random_forest_score: 0.67,
    risk_level: 'Дунд',
    review_status: 'Буруу анхааруулга',
    is_new: false,
    movement_summary: MOVEMENT_PATTERNS[1],
    movement_features: {
      orientation_changes_count: 2,
      hand_duration_sec: 1.5,
      sequence_duration_sec: 3.0,
      body_orientation_changes: 'Хурдан эргэлт 2 удаа (~120°) бүртгэгдсэн',
      hand_position_changes: 'Баруун гар их биеийн хажуу руу 1.5 сек шилжсэн',
      movement_sequence: 'Алхалт → Зогсолт → Эргэлт → Гарын хөдөлгөөн',
      movement_duration: '3.0 секунд',
    },
    genai_explanation: buildComputedExplanation(2, 1.5, 3.0, 0.64),
    employee_notes: 'Хэвийн зорчих хөдөлгөөн байсан.',
    reviewed_at: '2026-12-06 17:18:40',
    review_history: [
      {
        reviewed_at: '2026-12-06 17:18:40',
        reviewed_by: 'Ээлжийн менежер',
        status: 'Буруу анхааруулга',
        notes: 'Хэвийн зорчих хөдөлгөөн байсан.',
      },
    ],
  },
  {
    alert_id: 'INC-2026-108',
    timestamp: '2026-12-06 14:05:51',
    camera_id: 'CAM-02',
    camera_location: 'Гол тавиур',
    video_clip_id: 'CLIP-CAM02-108',
    ml_score: 0.91,
    logistic_regression_score: 0.87,
    random_forest_score: 0.94,
    risk_level: 'Өндөр',
    review_status: 'Шалгах шаардлагатай',
    is_new: false,
    movement_summary: MOVEMENT_PATTERNS[3],
    movement_features: {
      orientation_changes_count: 4,
      hand_duration_sec: 2.6,
      sequence_duration_sec: 3.0,
      body_orientation_changes: 'Толгой ба мөрний чиглэл 4 удаа (~165°) өөрчлөгдсөн',
      hand_position_changes: 'Хоёр бугуйн цэг 2.6 сек хугацаанд зэрэгцэн их биеийн төв рүү шилжсэн',
      movement_sequence: 'Хүлээлт → Эргэн харах → Гар сунгалт → Бие рүү таталт',
      movement_duration: '3.0 секунд',
    },
    genai_explanation: buildComputedExplanation(4, 2.6, 3.0, 0.91),
    employee_notes: '',
    reviewed_at: '',
    review_history: [],
  },
  {
    alert_id: 'INC-2026-107',
    timestamp: '2026-12-05 20:33:14',
    camera_id: 'CAM-03',
    camera_location: 'Кассны хэсэг',
    video_clip_id: 'CLIP-CAM03-107',
    ml_score: 0.35,
    logistic_regression_score: 0.32,
    random_forest_score: 0.37,
    risk_level: 'Бага',
    review_status: 'Буруу анхааруулга',
    is_new: false,
    movement_summary: MOVEMENT_PATTERNS[1],
    movement_features: {
      orientation_changes_count: 1,
      hand_duration_sec: 1.1,
      sequence_duration_sec: 3.0,
      body_orientation_changes: 'Эргэлт 1 удаа (~45°)',
      hand_position_changes: 'Хоёр гар цээжний түвшинд 1.1 сек тогтмол байрласан',
      movement_sequence: 'Зогсолт → Гар өргөлт → Алхалт',
      movement_duration: '3.0 секунд',
    },
    genai_explanation: buildComputedExplanation(1, 1.1, 3.0, 0.35),
    employee_notes: 'Хэвийн үйлчлүүлэгч байсан.',
    reviewed_at: '2026-12-05 20:41:09',
    review_history: [
      {
        reviewed_at: '2026-12-05 20:41:09',
        reviewed_by: 'Ээлжийн менежер',
        status: 'Буруу анхааруулга',
        notes: 'Хэвийн үйлчлүүлэгч байсан.',
      },
    ],
  },
  {
    alert_id: 'INC-2026-106',
    timestamp: '2026-12-05 16:28:47',
    camera_id: 'CAM-02',
    camera_location: 'Гол тавиур',
    video_clip_id: 'CLIP-CAM02-106',
    ml_score: 0.82,
    logistic_regression_score: 0.79,
    random_forest_score: 0.85,
    risk_level: 'Өндөр',
    review_status: 'Баталгаажсан',
    is_new: false,
    movement_summary: MOVEMENT_PATTERNS[0],
    movement_features: {
      orientation_changes_count: 3,
      hand_duration_sec: 2.3,
      sequence_duration_sec: 3.0,
      body_orientation_changes: 'Их бие 2.5 сек дотор 150° эргэсэн (3 өөрчлөлт)',
      hand_position_changes: 'Баруун гар тавиурын түвшнээс хажуу тийш 2.3 сек шилжсэн',
      movement_sequence: 'Харах → Гар сунгах → Бие эргүүлэх',
      movement_duration: '3.0 секунд',
    },
    genai_explanation: buildComputedExplanation(3, 2.3, 3.0, 0.82),
    employee_notes: 'Менежер шалгаж бүртгэсэн.',
    reviewed_at: '2026-12-05 16:36:20',
    review_history: [
      {
        reviewed_at: '2026-12-05 16:36:20',
        reviewed_by: 'Ээлжийн менежер',
        status: 'Баталгаажсан',
        notes: 'Менежер шалгаж бүртгэсэн.',
      },
    ],
  },
  {
    alert_id: 'INC-2026-105',
    timestamp: '2026-12-04 18:12:03',
    camera_id: 'CAM-02',
    camera_location: 'Гол тавиур',
    video_clip_id: 'CLIP-CAM02-105',
    ml_score: 0.58,
    logistic_regression_score: 0.55,
    random_forest_score: 0.61,
    risk_level: 'Дунд',
    review_status: 'Буруу анхааруулга',
    is_new: false,
    movement_summary: MOVEMENT_PATTERNS[2],
    movement_features: {
      orientation_changes_count: 2,
      hand_duration_sec: 1.6,
      sequence_duration_sec: 3.0,
      body_orientation_changes: 'Толгойн чиглэл 2 удаа солигдсон',
      hand_position_changes: 'Гар дээд түвшнээс бууж доошилсон (1.6 сек)',
      movement_sequence: 'Зогсолт → Бөхийлт → Холдох',
      movement_duration: '3.0 секунд',
    },
    genai_explanation: buildComputedExplanation(2, 1.6, 3.0, 0.58),
    employee_notes: 'Үнийн шошго шалгаж байсан хэвийн хөдөлгөөн.',
    reviewed_at: '2026-12-04 18:20:00',
    review_history: [
      {
        reviewed_at: '2026-12-04 18:20:00',
        reviewed_by: 'Ээлжийн менежер',
        status: 'Буруу анхааруулга',
        notes: 'Үнийн шошго шалгаж байсан хэвийн хөдөлгөөн.',
      },
    ],
  },
  {
    alert_id: 'INC-2026-104',
    timestamp: '2026-12-03 15:40:29',
    camera_id: 'CAM-02',
    camera_location: 'Гол тавиур',
    video_clip_id: 'CLIP-CAM02-104',
    ml_score: 0.87,
    logistic_regression_score: 0.83,
    random_forest_score: 0.9,
    risk_level: 'Өндөр',
    review_status: 'Баталгаажсан',
    is_new: false,
    movement_summary: MOVEMENT_PATTERNS[0],
    movement_features: {
      orientation_changes_count: 3,
      hand_duration_sec: 2.5,
      sequence_duration_sec: 3.0,
      body_orientation_changes: 'Их бие 3 удаа чиглэл сольсон',
      hand_position_changes: 'Гарын байрлал биеийн төв рүү 2.5 сек шилжсэн',
      movement_sequence: 'Зогсолт → Эргэж харах → Гараа татах → Алхах',
      movement_duration: '3.0 секунд',
    },
    genai_explanation: buildComputedExplanation(3, 2.5, 3.0, 0.87),
    employee_notes: 'Шалгаж баталгаажуулсан.',
    reviewed_at: '2026-12-03 15:49:11',
    review_history: [
      {
        reviewed_at: '2026-12-03 15:49:11',
        reviewed_by: 'Ээлжийн менежер',
        status: 'Баталгаажсан',
        notes: 'Шалгаж баталгаажуулсан.',
      },
    ],
  },
  {
    alert_id: 'INC-2026-103',
    timestamp: '2026-12-02 12:19:44',
    camera_id: 'CAM-01',
    camera_location: 'Үүдний хэсэг',
    video_clip_id: 'CLIP-CAM01-103',
    ml_score: 0.33,
    logistic_regression_score: 0.3,
    random_forest_score: 0.36,
    risk_level: 'Бага',
    review_status: 'Буруу анхааруулга',
    is_new: false,
    movement_summary: MOVEMENT_PATTERNS[2],
    movement_features: {
      orientation_changes_count: 1,
      hand_duration_sec: 1.0,
      sequence_duration_sec: 3.0,
      body_orientation_changes: '180° эргэлт 1 удаа',
      hand_position_changes: 'Гар биеийн дагуу 1.0 сек хэвийн хөдөлгөөнтэй',
      movement_sequence: 'Алхалт → Зогсолт → Буцах алхалт',
      movement_duration: '3.0 секунд',
    },
    genai_explanation: buildComputedExplanation(1, 1.0, 3.0, 0.33),
    employee_notes: 'Буцаж эргэсэн хэвийн хөдөлгөөн.',
    reviewed_at: '2026-12-02 12:25:18',
    review_history: [
      {
        reviewed_at: '2026-12-02 12:25:18',
        reviewed_by: 'Ээлжийн менежер',
        status: 'Буруу анхааруулга',
        notes: 'Буцаж эргэсэн хэвийн хөдөлгөөн.',
      },
    ],
  },
];

export function formatNowTimestamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

export function createSimulatedAlert(
  cameraId: string,
  cameraLocation: string,
  existingCount: number,
  cameraStatus: 'Онлайн' | 'Офлайн' = 'Онлайн',
  cameraName?: string
): { alert: AlertItem; videoClip: VideoClipItem } {
  const nowStr = formatNowTimestamp();
  const nextNum = 115 + existingCount;
  const clipId = `CLIP-${cameraId.replace('-', '')}-${nextNum}`;

  const tiers: RiskLevel[] = ['Бага', 'Дунд', 'Өндөр'];
  const risk: RiskLevel = tiers[Math.floor(Math.random() * tiers.length)];

  let lr: number;
  let rf: number;
  let combined: number;
  let orientationCount: number;
  let handDuration: number;
  let pattern: string;
  let sequenceText: string;

  if (risk === 'Өндөр') {
    lr = Number((0.79 + Math.random() * 0.1).toFixed(2));
    rf = Number((0.83 + Math.random() * 0.11).toFixed(2));
    combined = Number((lr * 0.4 + rf * 0.6).toFixed(2));
    orientationCount = 3 + (existingCount % 2);
    handDuration = Number((2.2 + (existingCount % 4) * 0.2).toFixed(1));
    pattern =
      MOVEMENT_PATTERNS[existingCount % 2 === 0 ? 0 : 1];
    sequenceText = 'Зогсолт → Мөр эргүүлэлт → Гарын огцом шилжилт → Хурдны өөрчлөлт';
  } else if (risk === 'Дунд') {
    lr = Number((0.59 + Math.random() * 0.13).toFixed(2));
    rf = Number((0.63 + Math.random() * 0.13).toFixed(2));
    combined = Number((lr * 0.4 + rf * 0.6).toFixed(2));
    orientationCount = 2;
    handDuration = Number((1.4 + (existingCount % 3) * 0.2).toFixed(1));
    pattern = MOVEMENT_PATTERNS[1];
    sequenceText = 'Алхалт → Түр зогсолт → Эргэн харах → Алхалт';
  } else {
    lr = Number((0.22 + Math.random() * 0.18).toFixed(2));
    rf = Number((0.26 + Math.random() * 0.2).toFixed(2));
    combined = Number((lr * 0.4 + rf * 0.6).toFixed(2));
    orientationCount = 1;
    handDuration = Number((0.7 + (existingCount % 3) * 0.2).toFixed(1));
    pattern = MOVEMENT_PATTERNS[2];
    sequenceText = 'Хэвийн зогсолт → Буцах алхалт';
  }

  const poseliftSeqId =
    ALERT_POSELIFT_SEQUENCE_IDS[existingCount % ALERT_POSELIFT_SEQUENCE_IDS.length];

  const videoClip: VideoClipItem = {
    clip_id: clipId,
    poselift_clip_id: poseliftSeqId,
    camera_id: cameraId,
    camera_location: cameraLocation,
    source_type: cameraStatus === 'Офлайн' ? 'unavailable' : 'demo_clip',
    video_url: '',
    pre_seconds: 5,
    post_seconds: 5,
    event_offset_sec: 5.0,
    duration_seconds: cameraStatus === 'Офлайн' ? 0.0 : 13.0,
    clip_window:
      cameraStatus === 'Офлайн'
        ? `Бичлэгийн эх үүсвэр холбогдоогүй (${cameraId} холболт тасарсан)`
        : `PoseLift Test ${poseliftSeqId} · ${nowStr.slice(11)} (-5с өмнө / +5с дараа)`,
    event_timestamp: nowStr,
  };

  const alert: AlertItem = {
    alert_id: `INC-2026-${nextNum}`,
    timestamp: nowStr,
    camera_id: cameraId,
    camera_name: cameraName || `${cameraId} — ${cameraLocation}`,
    camera_location: cameraLocation,
    video_clip_id: clipId,
    ml_score: combined,
    logistic_regression_score: lr,
    random_forest_score: rf,
    risk_level: risk,
    review_status: 'Шалгах шаардлагатай',
    is_new: true,
    movement_summary: pattern,
    movement_features: {
      orientation_changes_count: orientationCount,
      hand_duration_sec: handDuration,
      sequence_duration_sec: 3.0,
      body_orientation_changes: `Биеийн дээд хэсгийн өнцөг 3.0 сек цонхонд ${orientationCount} удаа өөрчлөгдсөн`,
      hand_position_changes: `Гарын байрлалын шилжилт ${handDuration.toFixed(1)} сек үргэлжилсэн`,
      movement_sequence: sequenceText,
      movement_duration: '3.0 секунд',
    },
    genai_explanation: buildComputedExplanation(orientationCount, handDuration, 3.0, combined),
    employee_notes: '',
    reviewed_at: '',
    review_history: [],
  };

  return { alert, videoClip };
}
