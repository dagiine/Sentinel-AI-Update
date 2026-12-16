import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ReviewStatus, RiskLevel } from '../data/mockData';

export type Lang = 'mn' | 'en';

interface LanguageContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  toggleLang: () => void;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'mn',
  setLang: () => undefined,
  toggleLang: () => undefined,
});

function readInitialLang(): Lang {
  if (typeof window === 'undefined') return 'mn';
  try {
    const saved = localStorage.getItem('sentinel-lang');
    if (saved === 'en' || saved === 'mn') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'mn';
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Lang>(readInitialLang);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
    try {
      localStorage.setItem('sentinel-lang', lang);
    } catch {
      // Ignore storage errors
    }
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => (prev === 'mn' ? 'en' : 'mn'));
  }, []);

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggleLang }}>
      {children}
    </LanguageContext.Provider>
  );
};

export function useLang(): LanguageContextValue {
  return useContext(LanguageContext);
}

export function trCameraStatus(status: 'Онлайн' | 'Офлайн' | string, lang: Lang): string {
  if (lang === 'mn') {
    return status === 'Онлайн' ? 'Холбогдсон' : 'Холболт тасарсан';
  }
  return status === 'Онлайн' ? 'Online' : 'Offline';
}

export function trMotionStatus(motionStatus: string, lang: Lang): string {
  if (lang === 'mn') return motionStatus;
  if (motionStatus === 'Хэвийн') return 'Normal';
  if (motionStatus === 'Анхааруулгатай') return 'Alert';
  if (motionStatus === 'Холболт тасарсан') return 'Offline';
  return motionStatus;
}

export function trRisk(risk: RiskLevel, lang: Lang, withSuffix = true): string {
  if (lang === 'mn') {
    if (!withSuffix) return risk;
    return risk === 'Өндөр' ? 'Өндөр эрсдэл' : risk === 'Дунд' ? 'Дунд эрсдэл' : 'Бага эрсдэл';
  }
  if (!withSuffix) {
    return risk === 'Өндөр' ? 'High' : risk === 'Дунд' ? 'Medium' : 'Low';
  }
  return risk === 'Өндөр' ? 'High Risk' : risk === 'Дунд' ? 'Medium Risk' : 'Low Risk';
}

export function trReviewStatus(status: ReviewStatus, lang: Lang): string {
  if (lang === 'mn') return status;
  if (status === 'Шалгах шаардлагатай') return 'Needs Review';
  if (status === 'Баталгаажсан') return 'Confirmed';
  if (status === 'Буруу анхааруулга') return 'False Alert';
  return status;
}

export function trDisclaimer(lang: Lang): string {
  if (lang === 'mn') {
    return 'AI-ийн илрүүлэлт нь урьдчилсан дохио бөгөөд эцсийн дүгнэлт биш. Ажилтан бичлэгийг шалгана.';
  }
  return 'AI alerts are preliminary flags, not a final determination. Staff must verify all footage.';
}

const WEEKDAY_EN_MAP: Record<string, string> = {
  Дав: 'Mon',
  Мяг: 'Tue',
  Лха: 'Wed',
  Пүр: 'Thu',
  Баа: 'Fri',
  Бям: 'Sat',
  Ням: 'Sun',
};

export function trWeekday(dayMn: string, lang: Lang): string {
  if (lang === 'mn') return dayMn;
  return WEEKDAY_EN_MAP[dayMn] || dayMn;
}

const PHRASE_EN_MAP: Record<string, string> = {
  // Camera names & locations
  Үүд: 'Entrance',
  'Үүдний хэсэг': 'Entrance Zone',
  'Гол тавиур': 'Main Aisle',
  Касс: 'Checkout',
  'Кассны хэсэг': 'Checkout Area',
  Агуулах: 'Stockroom',
  'Барааны өрөө': 'Stockroom',
  'Утасны камер': 'Mobile Camera',
  'Шууд урсгал': 'Live stream',
  'Байршуулсан бичлэг': 'Uploaded clip',
  'CAM-01 — Үүд': 'CAM-01 — Entrance',
  'CAM-02 — Гол тавиур': 'CAM-02 — Main Aisle',
  'CAM-03 — Касс': 'CAM-03 — Checkout',
  'CAM-04 — Агуулах': 'CAM-04 — Stockroom',
  // Movement summaries
  'Гарын байрлал болон хөдөлгөөний дараалалд хэвийн бус өөрчлөлт ажиглагдсан.':
    'Unusual hand movement and potential concealment gesture detected.',
  'Биеийн хөдөлгөөний дараалалд анхаарал татахуйц хэв маяг илэрсэн.':
    'Suspicious body movement pattern flagged near merchandise.',
  'Хөдөлгөөний үргэлжлэх хугацаа болон байрлалын өөрчлөлтөд хэвийн бус шинж ажиглагдсан.':
    'Irregular dwell time and sudden posture shift detected.',
  'Сургалтын өгөгдөлд тодорхойлогдсон хэвийн бус хөдөлгөөний хэв маягтай төстэй байна.':
    'Behavior matches shoplifting patterns identified in PoseLift training data.',
  'Биеийн болон гарын бүсийн хөдөлгөөний эрчим огцом нэмэгдсэн цэг илэрлээ.':
    'Sudden spike in upper-body and hand-reach activity detected.',
  'Дунд зэргийн хөдөлгөөний шилжилт бүртгэгдлээ — бичлэг дээр нягтална уу.':
    'Moderate hand-reach activity logged — review clip to verify.',
  'Тайван / хэвийн зогсолтын хөдөлгөөн, сэжигтэй гажилт илэрсэнгүй.':
    'Routine shopper posture with no suspicious activity detected.',
  // Timeline events
  'Орох бүсийн хэвийн хөдөлгөөн': 'Normal foot traffic at entrance',
  'Хаалга орчимд 1.8 сек түр зогссон': 'Paused 1.8s near doorway',
  'Касс орчмын хэвийн хөдөлгөөн': 'Routine checkout activity',
  'Бөхийж босох хөдөлгөөн': 'Bent down and stood back up',
  'Ээлжийн менежер': 'Shift Manager',
  'Хэрэглэгч': 'Staff Member',
  'PoseLift траекторид хөдөлгөөний өөрчлөлт илэрсэн':
    'Motion anomaly flagged in PoseLift trajectory',
  'Гарын байрлалын өөрчлөлт бүртгэгдсэн': 'Hand-reach displacement logged',
  'Орсон → Шалгагдсан цонх → Гарсан': 'Entered → Flagged Window → Exited',
  // Mock notes & history
  'Хайрцаг өргөж тавьсан хэвийн хөдөлгөөн байсан.': 'Staff lifting and restocking a box — normal activity.',
  'Ээлжийн менежер бичлэгийг нягталж баталгаажуулсан.':
    'Clip reviewed and confirmed by shift manager.',
  'Бичлэгээр нягталж бүртгэсэн.': 'Verified via playback and logged.',
  'Хэвийн зорчих хөдөлгөөн байсан.': 'Normal customer walking through aisle.',
  'Хэвийн үйлчлүүлэгч байсан.': 'Routine shopper behavior.',
  'Менежер шалгаж бүртгэсэн.': 'Reviewed and logged by manager.',
  'Үнийн шошго шалгаж байсан хэвийн хөдөлгөөн.': 'Shopper checking price tag — no theft.',
  'Шалгаж баталгаажуулсан.': 'Reviewed and confirmed.',
  'Буцаж эргэсэн хэвийн хөдөлгөөн.': 'Routine turning and browsing movement.',
};

export function trText(text: string, lang: Lang): string {
  if (lang === 'mn' || !text) return text;
  if (PHRASE_EN_MAP[text]) return PHRASE_EN_MAP[text];

  // Camera name format "CAM-01 — Үүд"
  const camDashIdx = text.indexOf(' — ');
  if (camDashIdx !== -1) {
    const prefix = text.slice(0, camDashIdx);
    const loc = text.slice(camDashIdx + 3);
    const trLoc = PHRASE_EN_MAP[loc] || loc;
    return `${prefix} — ${trLoc}`;
  }

  // Computed explanation pattern
  const expMatch = text.match(
    /^([\d.]+) секундийн шинжилгээний цонхонд их биеийн чиглэл (\d+) удаа өөрчлөгдөж, гарын байрлалын шилжилт ([\d.]+) секунд үргэлжилсэн байна \(загварын магадлал: (\d+)%\)/
  );
  if (expMatch) {
    return `Within the ${expMatch[1]}s window, torso orientation shifted ${expMatch[2]} time(s) while hand displacement lasted ${expMatch[3]}s (${expMatch[4]}% confidence). Please review the clip to verify.`;
  }

  // Duration patterns
  const durMatch = text.match(/^([\d.]+) секунд(?: \((.+)\))?$/);
  if (durMatch) {
    const extra = durMatch[2]
      ? ` (${durMatch[2].replace('кадр', 'frames')})`
      : '';
    return `${durMatch[1]}s${extra}`;
  }

  // Clip window patterns
  if (text.includes('(-5с өмнө / +5с дараа)')) {
    return text
      .replace('орчим ', '')
      .replace('(-5с өмнө / +5с дараа)', '(-5s pre / +5s post)');
  }
  if (text.startsWith('Бичлэгийн эх үүсвэр холбогдоогүй')) {
    return text
      .replace('Бичлэгийн эх үүсвэр холбогдоогүй', 'Video source unavailable')
      .replace('холболт тасарсан', 'offline');
  }
  if (text.includes('· Оргил:')) {
    return text.replace('· Оргил:', '· Peak:').replace(/с$/, 's');
  }

  return text;
}
