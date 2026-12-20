import { initializeApp, getApp, getApps } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
  getAuth,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { AlertItem, CameraItem, ReviewStatus, RiskLevel } from '../data/mockData';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
const googleProvider = new GoogleAuthProvider();

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export const logOut = () => signOut(auth);

export async function signInWithGoogleWithResult(): Promise<AuthActionResult> {
  try {
    await signInWithPopup(auth, googleProvider);
    return { ok: true, msg: 'Google бүртгэлээр амжилттай нэвтэрлээ.' };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    if (code === 'auth/unauthorized-domain') {
      return {
        ok: false,
        msg: `Энэ домэйн (${host}) Firebase Auth дээр зөвшөөрөгдөөгүй байна. Firebase Console → Authentication → Settings → Authorized domains хэсэгт «${host}» хаягийг нэмнэ үү.`,
      };
    }
    if (code === 'auth/popup-blocked') {
      return {
        ok: false,
        msg: 'Хөтөч Google нэвтрэх цонхыг (Pop-up) хаасан байна. Хаягийн мөр дээрх Pop-up зөвшөөрөхийг дарж дахин оролдох эсвэл дээрх нэвтрэх нэр/имэйлээр орно уу.',
      };
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return {
        ok: false,
        msg: 'Google нэвтрэх цонх хаагдлаа. Дахин оролдоно уу.',
      };
    }
    if (code === 'auth/operation-not-allowed') {
      return {
        ok: false,
        needsProviderEnable: true,
        msg: 'Firebase Console → Authentication → Sign-in method хэсэгт Google нэвтрэлтийг идэвхжүүлнэ үү.',
      };
    }
    return { ok: false, msg: 'Google-ээр нэвтрэх үед алдаа гарлаа. Дахин оролдоно уу.' };
  }
}

function toAuthEmail(identifier: string): { email: string; isSynthetic: boolean } {
  const trimmed = identifier.trim().toLowerCase();
  if (trimmed.includes('@')) {
    return { email: trimmed, isSynthetic: false };
  }
  const cleanUser = trimmed.replace(/[^a-z0-9._-]/g, '') || 'operator';
  return { email: `${cleanUser}@sentinel.local`, isSynthetic: true };
}

export interface AuthActionResult {
  ok: boolean;
  msg: string;
  needsProviderEnable?: boolean;
}

function mapFirebaseAuthError(err: unknown): AuthActionResult {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  if (code === 'auth/operation-not-allowed') {
    return {
      ok: false,
      needsProviderEnable: true,
      msg: 'Firebase Console -> Authentication -> Sign-in method хэсэгт Email/Password нэвтрэлтийг идэвхжүүлэх шаардлагатай. Эсвэл Google-ээр шууд нэвтэрч болно.',
    };
  }
  if (code === 'auth/email-already-in-use') {
    return { ok: false, msg: 'Энэ нэвтрэх нэр эсвэл имэйл аль хэдийн бүртгэгдсэн байна.' };
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/invalid-login-credentials' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return { ok: false, msg: 'Нэвтрэх нэр эсвэл нууц үг буруу байна.' };
  }
  if (code === 'auth/weak-password') {
    return { ok: false, msg: 'Нууц үг хамгийн багадаа 6 тэмдэгт байх ёстой.' };
  }
  if (code === 'auth/invalid-email') {
    return { ok: false, msg: 'Нэвтрэх нэр эсвэл имэйл хаягаа зөв оруулна уу.' };
  }
  if (code === 'auth/too-many-requests') {
    return { ok: false, msg: 'Олон удаа оролдсон тул түр хүлээгээд дахин оролдоно уу.' };
  }
  if (code === 'auth/network-request-failed') {
    return { ok: false, msg: 'Сүлжээний холболт амжилтгүй боллоо. Интернэт холболтоо шалгана уу.' };
  }
  return { ok: false, msg: 'Нэвтрэх үед алдаа гарлаа. Дахин оролдоно уу.' };
}

export async function registerWithCredentials(
  identifier: string,
  password: string,
  displayName?: string
): Promise<AuthActionResult> {
  const cleanId = identifier.trim();
  if (cleanId.length < 3) {
    return { ok: false, msg: 'Нэвтрэх нэр эсвэл имэйл дор хаяж 3 тэмдэгт байна.' };
  }
  if (password.length < 6) {
    return { ok: false, msg: 'Нууц үг дор хаяж 6 тэмдэгт байх ёстой.' };
  }

  const { email, isSynthetic } = toAuthEmail(cleanId);
  const label = (displayName?.trim() || cleanId.split('@')[0] || 'Оператор').slice(0, 100);

  let credUser: User;
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    credUser = cred.user;
  } catch (err) {
    return mapFirebaseAuthError(err);
  }

  try {
    await updateProfile(credUser, { displayName: label });
  } catch (err) {
    console.warn('Display name update skipped:', err);
  }

  if (!isSynthetic) {
    void sendEmailVerification(credUser).catch(() => undefined);
  }

  try {
    await syncUserProfile(credUser, label);
  } catch (err) {
    console.error('Initial profile sync failed after registration:', err);
  }

  return { ok: true, msg: 'Шинэ бүртгэл амжилттай үүсэж нэвтэрлээ.' };
}

export async function signInWithCredentials(
  identifier: string,
  password: string
): Promise<AuthActionResult> {
  if (!identifier.trim() || !password) {
    return { ok: false, msg: 'Нэвтрэх нэр болон нууц үгээ оруулна уу.' };
  }
  const { email } = toAuthEmail(identifier);
  try {
    await signInWithEmailAndPassword(auth, email, password);
    return { ok: true, msg: 'Амжилттай нэвтэрлээ.' };
  } catch (err) {
    return mapFirebaseAuthError(err);
  }
}

function sanitizeId(raw: string, fallback: string, maxLen = 24): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, maxLen);
  return cleaned.length >= 2 ? cleaned : fallback;
}

const syncProfileQueue = new Map<string, Promise<void>>();

export async function syncUserProfile(user: User, overrideDisplayName?: string): Promise<void> {
  const previous = syncProfileQueue.get(user.uid) || Promise.resolve();

  const currentTask = previous
    .catch(() => undefined)
    .then(async () => {
      const path = `users/${user.uid}`;
      const ref = doc(db, 'users', user.uid);
      const displayName = (
        overrideDisplayName ||
        user.displayName ||
        user.email?.split('@')[0] ||
        'Хэрэглэгч'
      )
        .trim()
        .slice(0, 100);
      const email = (user.email || 'user@sentinel.local').trim().slice(0, 160);

      try {
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          await setDoc(ref, {
            uid: user.uid,
            displayName,
            email,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, {
            displayName,
            email,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    });

  const guarded = currentTask.finally(() => {
    if (syncProfileQueue.get(user.uid) === guarded) {
      syncProfileQueue.delete(user.uid);
    }
  });
  syncProfileQueue.set(user.uid, guarded);
  return guarded;
}

export interface RegisterCameraInput {
  cameraId: string;
  location: string;
  sourceType: 'rtsp' | 'webrtc' | 'usb';
  streamUrl: string;
  resolution: string;
  fps: number;
  status: 'Онлайн' | 'Офлайн';
}

export function subscribeUserCameras(
  uid: string,
  onData: (cameras: CameraItem[]) => void,
  onError?: (err: Error) => void
): () => void {
  const colPath = 'cameras';
  const q = query(collection(db, colPath), where('ownerUid', '==', uid), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: CameraItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          docId: d.id,
          camera_id: String(data.cameraId || d.id),
          name: String(data.name || `${data.cameraId} — ${data.location}`),
          location: String(data.location || 'Байршил'),
          status: data.status === 'Офлайн' ? 'Офлайн' : 'Онлайн',
          motion_status: String(data.motionStatus || 'Хэвийн'),
          fps: Number(data.fps || 15),
          resolution: String(data.resolution || '1920x1080'),
          sourceType:
            data.sourceType === 'webrtc' || data.sourceType === 'usb' ? data.sourceType : 'rtsp',
          streamUrl: String(data.streamUrl || ''),
          isRegistered: true,
          last_frame_time: 'Шууд бүртгэл',
          timeline: [
            {
              time: 'Бүртгэгдсэн',
              event: `${data.sourceType === 'webrtc' ? 'Утасны WebRTC суваг' : data.sourceType === 'usb' ? 'USB камер' : 'IP/RTSP камер'} системд холбогдлоо.`,
              score: 0.12,
              risk: 'Бага' as RiskLevel,
            },
          ],
        };
      });
      items.sort((a, b) => a.camera_id.localeCompare(b.camera_id));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function registerCameraInDb(
  uid: string,
  input: RegisterCameraInput
): Promise<string> {
  const safeCamId = sanitizeId(input.cameraId, `CAM-${Date.now().toString().slice(-4)}`, 24);
  const safeLoc = input.location.trim().slice(0, 80) || 'Шинэ бүс';
  const safeName = `${safeCamId} — ${safeLoc}`.slice(0, 120);
  const safeStreamUrl = input.streamUrl.trim().slice(0, 240);
  const safeResolution = (input.resolution.trim() || '1920x1080').slice(0, 20);
  const safeFps = Math.max(1, Math.min(60, Math.round(Number(input.fps) || 15)));
  const status: 'Онлайн' | 'Офлайн' = input.status === 'Офлайн' ? 'Офлайн' : 'Онлайн';
  const motionStatus = status === 'Офлайн' ? 'Холболт тасарсан' : 'Хэвийн';

  const docId = `${uid.slice(0, 12)}_${safeCamId}_${Date.now().toString().slice(-4)}`.replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  const path = `cameras/${docId}`;

  try {
    await setDoc(doc(db, 'cameras', docId), {
      ownerUid: uid,
      cameraId: safeCamId,
      name: safeName,
      location: safeLoc,
      sourceType: input.sourceType,
      streamUrl: safeStreamUrl,
      resolution: safeResolution,
      fps: safeFps,
      status,
      motionStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return safeCamId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCameraInDb(
  docId: string,
  cameraId: string,
  updates: {
    location: string;
    sourceType?: 'rtsp' | 'webrtc' | 'usb';
    streamUrl?: string;
    resolution?: string;
    fps?: number;
    status: 'Онлайн' | 'Офлайн';
  }
): Promise<void> {
  const safeLoc = updates.location.trim().slice(0, 80) || 'Байршил';
  const safeName = `${cameraId} — ${safeLoc}`.slice(0, 120);
  const status: 'Онлайн' | 'Офлайн' = updates.status === 'Офлайн' ? 'Офлайн' : 'Онлайн';
  const motionStatus = status === 'Офлайн' ? 'Холболт тасарсан' : 'Хэвийн';
  const path = `cameras/${docId}`;

  try {
    await updateDoc(doc(db, 'cameras', docId), {
      name: safeName,
      location: safeLoc,
      sourceType: updates.sourceType || 'rtsp',
      streamUrl: (updates.streamUrl || '').trim().slice(0, 240),
      resolution: (updates.resolution || '1920x1080').slice(0, 20),
      fps: Math.max(1, Math.min(60, Math.round(Number(updates.fps) || 15))),
      status,
      motionStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCameraInDb(docId: string): Promise<void> {
  const path = `cameras/${docId}`;
  try {
    await deleteDoc(doc(db, 'cameras', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface SavedAlertReview {
  alertId: string;
  cameraId: string;
  cameraName: string;
  cameraLocation: string;
  timestampLabel: string;
  mlScore: number;
  riskLevel: RiskLevel;
  movementSummary: string;
  reviewStatus: ReviewStatus;
  employeeNotes: string;
  reviewedAt: string;
  hasClip?: boolean;
  clipWindow?: string;
  clipDurationSec?: number;
  clipPreSec?: number;
  clipEventOffsetSec?: number;
  clipFrameCount?: number;
}

function alertDocIdFor(uid: string, rawAlertId: string): { safeAlertId: string; docId: string } {
  const safeAlertId = sanitizeId(rawAlertId, 'INC-2026', 32);
  const docId = `${uid.slice(0, 12)}_${safeAlertId}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  return { safeAlertId, docId };
}

export function subscribeUserAlerts(
  uid: string,
  onData: (rows: SavedAlertReview[]) => void,
  onError?: (err: Error) => void
): () => void {
  const colPath = 'alerts';
  const q = query(collection(db, colPath), where('ownerUid', '==', uid), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const rows: SavedAlertReview[] = snapshot.docs.map((d) => {
        const data = d.data();
        const reviewStatus: ReviewStatus =
          data.reviewStatus === 'Баталгаажсан' || data.reviewStatus === 'Буруу анхааруулга'
            ? data.reviewStatus
            : 'Шалгах шаардлагатай';
        const riskLevel: RiskLevel =
          data.riskLevel === 'Өндөр' || data.riskLevel === 'Дунд' || data.riskLevel === 'Бага'
            ? data.riskLevel
            : 'Дунд';
        const cameraId = String(data.cameraId || 'CAM-01');
        const cameraLocation = String(data.cameraLocation || 'Бүс');
        return {
          alertId: String(data.alertId || d.id),
          cameraId,
          cameraName: String(data.cameraName || `${cameraId} — ${cameraLocation}`),
          cameraLocation,
          timestampLabel: String(data.timestampLabel || data.reviewedAt || ''),
          mlScore: typeof data.mlScore === 'number' ? data.mlScore : 0.72,
          riskLevel,
          movementSummary: String(data.movementSummary || 'Хөдөлгөөний хэв маягт сэжигтэй өөрчлөлт илэрсэн.'),
          reviewStatus,
          employeeNotes: String(data.employeeNotes || ''),
          reviewedAt: String(data.reviewedAt || ''),
          hasClip: data.hasClip === true,
          clipWindow: typeof data.clipWindow === 'string' ? data.clipWindow : undefined,
          clipDurationSec:
            typeof data.clipDurationSec === 'number' ? data.clipDurationSec : undefined,
          clipPreSec: typeof data.clipPreSec === 'number' ? data.clipPreSec : undefined,
          clipEventOffsetSec:
            typeof data.clipEventOffsetSec === 'number' ? data.clipEventOffsetSec : undefined,
          clipFrameCount: typeof data.clipFrameCount === 'number' ? data.clipFrameCount : undefined,
        };
      });
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function upsertAlertReviewInDb(
  uid: string,
  alert: AlertItem,
  status: ReviewStatus,
  notes: string,
  reviewedAt: string
): Promise<void> {
  const { safeAlertId, docId } = alertDocIdFor(uid, alert.alert_id);
  const path = `alerts/${docId}`;
  const ref = doc(db, 'alerts', docId);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerUid: uid,
        alertId: safeAlertId,
        cameraId: sanitizeId(alert.camera_id, 'CAM-01', 24),
        cameraName: (alert.camera_name || `${alert.camera_id} — ${alert.camera_location}`).slice(
          0,
          120
        ),
        cameraLocation: (alert.camera_location || 'Бүс').slice(0, 80),
        timestampLabel: (alert.timestamp || reviewedAt).slice(0, 32),
        mlScore: Math.max(0, Math.min(1, Number(alert.ml_score) || 0.5)),
        riskLevel: alert.risk_level,
        movementSummary: (alert.movement_summary || 'Хөдөлгөөн илэрсэн').slice(0, 300),
        reviewStatus: status,
        employeeNotes: notes.trim().slice(0, 500),
        reviewedAt: reviewedAt.slice(0, 32),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        reviewStatus: status,
        employeeNotes: notes.trim().slice(0, 500),
        reviewedAt: reviewedAt.slice(0, 32),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function sampleEvenFrames(frames: string[], maxCount = 12): string[] {
  const valid = frames.filter((f) => typeof f === 'string' && f.startsWith('data:image/'));
  if (valid.length <= maxCount) return valid;
  const result: string[] = [];
  for (let i = 0; i < maxCount; i++) {
    const idx = Math.round((i * (valid.length - 1)) / Math.max(1, maxCount - 1));
    result.push(valid[idx]);
  }
  return result;
}

async function compressFrameDataUrl(srcDataUrl: string, maxWidth = 360): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  if (
    srcDataUrl.startsWith('data:image/jpeg;base64,') &&
    srcDataUrl.length <= 28000
  ) {
    return srcDataUrl;
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('Image decode failed'));
      im.src = srcDataUrl;
    });
    const natW = img.naturalWidth || 320;
    const natH = img.naturalHeight || 180;
    const attempts = [
      { width: Math.min(maxWidth, natW), q: 0.52 },
      { width: Math.min(300, natW), q: 0.42 },
      { width: Math.min(240, natW), q: 0.34 },
    ];
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    for (const att of attempts) {
      const scale = Math.min(1, att.width / Math.max(1, natW));
      canvas.width = Math.max(120, Math.round(natW * scale));
      canvas.height = Math.max(68, Math.round(natH * scale));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const out = canvas.toDataURL('image/jpeg', att.q);
      if (
        out.length >= 32 &&
        out.length <= 75000 &&
        /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(out)
      ) {
        return out;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveAlertClipFramesInDb(
  uid: string,
  alertId: string,
  meta: {
    clipWindow: string;
    durationSec: number;
    preSec: number;
    eventOffsetSec: number;
  },
  rawFrames: string[]
): Promise<number> {
  const { docId } = alertDocIdFor(uid, alertId);
  const path = `alerts/${docId}/clipFrames`;
  const sampled = sampleEvenFrames(rawFrames, 12);
  if (sampled.length === 0) return 0;

  const compressed: string[] = [];
  for (const frame of sampled) {
    const out = await compressFrameDataUrl(frame, 360);
    if (out) compressed.push(out);
  }
  if (compressed.length === 0) return 0;

  try {
    const batch = writeBatch(db);
    compressed.forEach((dataUrl, idx) => {
      const frameDocId = `f${String(idx).padStart(2, '0')}`;
      batch.set(doc(db, 'alerts', docId, 'clipFrames', frameDocId), {
        ownerUid: uid,
        frameIndex: idx,
        dataUrl,
        createdAt: serverTimestamp(),
      });
    });
    batch.update(doc(db, 'alerts', docId), {
      hasClip: true,
      clipWindow: meta.clipWindow.slice(0, 160),
      clipDurationSec: Math.max(0, Math.min(600, Number(meta.durationSec) || 10)),
      clipPreSec: Math.max(0, Math.min(120, Number(meta.preSec) || 5)),
      clipEventOffsetSec: Math.max(0, Math.min(600, Number(meta.eventOffsetSec) || 5)),
      clipFrameCount: compressed.length,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return compressed.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadAlertClipFramesFromDb(
  uid: string,
  alertId: string
): Promise<string[]> {
  const { docId } = alertDocIdFor(uid, alertId);
  const path = `alerts/${docId}/clipFrames`;
  try {
    const q = query(
      collection(db, 'alerts', docId, 'clipFrames'),
      where('ownerUid', '==', uid),
      limit(24)
    );
    const snap = await getDocs(q);
    const rows = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          index: Number(data.frameIndex ?? 0),
          dataUrl: typeof data.dataUrl === 'string' ? data.dataUrl : '',
        };
      })
      .filter((r) => r.dataUrl.startsWith('data:image/jpeg;base64,'))
      .sort((a, b) => a.index - b.index);
    return rows.map((r) => r.dataUrl);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface StoredAiReport {
  docId: string;
  alertId: string;
  cameraId: string;
  cameraLocation: string;
  date: string;
  time: string;
  anomalyScore: number;
  riskLevel: string;
  eventDuration: number;
  status: string;
  title: string;
  eventLabel: string;
  aiSummary: string;
  whyFlagged: string;
  recommendedActions: string[];
  disclaimer: string;
  language: 'mn' | 'en';
  model: string;
  generatedAt: string;
}

export function subscribeUserAiReports(
  uid: string,
  onData: (reports: StoredAiReport[]) => void,
  onError?: (err: Error) => void
): () => void {
  const colPath = 'aiReports';
  const q = query(collection(db, colPath), where('ownerUid', '==', uid), limit(30));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: StoredAiReport[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          docId: d.id,
          alertId: String(data.alertId || ''),
          cameraId: String(data.cameraId || ''),
          cameraLocation: String(data.cameraLocation || ''),
          date: String(data.date || ''),
          time: String(data.time || ''),
          anomalyScore: typeof data.anomalyScore === 'number' ? data.anomalyScore : 0,
          riskLevel: String(data.riskLevel || 'Medium'),
          eventDuration: typeof data.eventDuration === 'number' ? data.eventDuration : 10,
          status: String(data.status || 'Pending Review'),
          title: String(data.title || 'SENTINEL AI — INCIDENT REPORT'),
          eventLabel: String(data.eventLabel || 'Abnormal Movement Detected'),
          aiSummary: String(data.aiSummary || ''),
          whyFlagged: String(data.whyFlagged || ''),
          recommendedActions: Array.isArray(data.recommendedActions)
            ? data.recommendedActions.map((x) => String(x || '')).filter(Boolean).slice(0, 8)
            : [],
          disclaimer: String(data.disclaimer || ''),
          language: data.language === 'en' ? 'en' : 'mn',
          model: String(data.model || 'gemini-helium'),
          generatedAt: String(data.generatedAt || ''),
        };
      });
      items.sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function saveAiReportInDb(
  uid: string,
  report: {
    alert_id: string;
    title: string;
    event_label: string;
    ai_summary: string;
    why_flagged: string;
    recommended_actions: string[];
    disclaimer: string;
    language: 'mn' | 'en';
    model: string;
    generated_at: string;
    detection: {
      camera_id: string;
      camera_location?: string;
      date: string;
      time: string;
      anomaly_score: number;
      risk_level: string;
      event_duration: number;
      status: string;
    };
  }
): Promise<string> {
  const { safeAlertId, docId } = alertDocIdFor(uid, report.alert_id);
  const path = `aiReports/${docId}`;
  const ref = doc(db, 'aiReports', docId);
  const actions = report.recommended_actions
    .map((s) => s.trim().slice(0, 240))
    .filter(Boolean)
    .slice(0, 8);
  const safeActions = actions.length > 0 ? actions : ['Review associated camera footage.'];

  try {
    const snap = await getDoc(ref);
    const body = {
      cameraId: report.detection.camera_id.trim().slice(0, 32) || 'CAM-01',
      cameraLocation: (report.detection.camera_location || '').trim().slice(0, 80),
      date: report.detection.date.trim().slice(0, 16),
      time: report.detection.time.trim().slice(0, 16),
      anomalyScore: Math.max(0, Math.min(1, Number(report.detection.anomaly_score) || 0)),
      riskLevel: report.detection.risk_level.trim().slice(0, 24) || 'Medium',
      eventDuration: Math.max(0, Math.min(600, Number(report.detection.event_duration) || 10)),
      status: report.detection.status.trim().slice(0, 40) || 'Pending Review',
      title: report.title.trim().slice(0, 120) || 'SENTINEL AI — INCIDENT REPORT',
      eventLabel: report.event_label.trim().slice(0, 120) || 'Abnormal Movement Detected',
      aiSummary: report.ai_summary.trim().slice(0, 1200) || 'Event flagged for review.',
      whyFlagged: report.why_flagged.trim().slice(0, 600),
      recommendedActions: safeActions,
      disclaimer:
        report.disclaimer.trim().slice(0, 400) ||
        'AI-generated preliminary report. Human review required.',
      language: report.language === 'en' ? 'en' : 'mn',
      model: report.model.trim().slice(0, 64) || 'gemini-helium',
      generatedAt: report.generated_at.trim().slice(0, 40) || new Date().toISOString(),
      updatedAt: serverTimestamp(),
    };

    if (!snap.exists()) {
      await setDoc(ref, {
        ownerUid: uid,
        alertId: safeAlertId,
        ...body,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, body);
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAiReportInDb(docId: string): Promise<void> {
  const path = `aiReports/${docId}`;
  try {
    await deleteDoc(doc(db, 'aiReports', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
