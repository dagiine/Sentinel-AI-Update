export interface WindowScore {
  person_id: string;
  start_frame: number;
  end_frame: number;
  nll: number;
}
export interface TrackResult {
  model_source: 'Dec04_1858';
  score_type: 'nll_bits_per_dimension';
  anomaly_score: null;
  calibrated: false;
  windows_analyzed: number;
  invalid_windows: number;
  peak: WindowScore;
  windows: WindowScore[];
}
export async function analyzePoseTracks(tracks: unknown, signal?: AbortSignal): Promise<TrackResult> {
  const response = await fetch(getSignalHttpUrl('/api/ml/analyze-tracks'), {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ tracks, stride: 6 }), signal,
  });
  const body = await response.json();
  if (!response.ok) throw new Error(typeof body.detail === 'string' ? body.detail : 'STG-NF request failed');
  if (body.model_source !== 'Dec04_1858' || !Number.isFinite(body.peak?.nll)) throw new Error('Unexpected model result');
  return body as TrackResult;
}

export interface VideoWindow extends WindowScore { start_sec: number; end_sec: number; }
export interface VideoResult extends Omit<TrackResult,'peak'|'windows'> {
  peak: VideoWindow;
  windows: VideoWindow[];
  pose_source: string;
  tracker: string;
  review_threshold: number|null;
  review_candidates: VideoWindow[];
  sampled_frames: number;
  pose_frames: number;
  sample_fps: number;
  duration_sec: number;
}
export async function analyzeVideo(video: Blob, ext: string, signal?: AbortSignal): Promise<VideoResult> {
  const response = await fetch(getSignalHttpUrl(`/api/ml/analyze-video?ext=${encodeURIComponent(ext)}`), {
    method:'POST', headers:{'Content-Type':'application/octet-stream'}, body:video, signal,
  });
  const body = await response.json();
  if (!response.ok) throw new Error(typeof body.detail === 'string' ? body.detail : 'Video analysis failed');
  if (body.model_source !== 'Dec04_1858' || !Number.isFinite(body.peak?.nll)) throw new Error('Unexpected model result');
  return body as VideoResult;
}
