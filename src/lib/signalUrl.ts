/**
 * Vercel дээр deploy хийсэн фронтендээс гаднын Node signaling сервер (Render/Railway/Fly.io)
 * руу холбогдох бол `VITE_SIGNAL_URL` орчны хувьсагчийг ашиглана (жишээ: https://sentinel-signal.onrender.com).
 * Хоосон үед одоогийн домэйн дээрх `/api/pairing/*` болон `/ws/signal`-ийг ашиглана.
 */
export function getSignalHttpUrl(path: string): string {
  const base = (import.meta.env.VITE_SIGNAL_URL || '').trim().replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

export function getSignalWsUrl(): string {
  const rawBase = (import.meta.env.VITE_SIGNAL_URL || '').trim().replace(/\/+$/, '');
  if (rawBase) {
    const wsBase = rawBase.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
    return `${wsBase}/ws/signal`;
  }
  const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProto}//${window.location.host}/ws/signal`;
}
