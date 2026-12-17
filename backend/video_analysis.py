"""Decode video at training cadence, produce separate consecutive pose windows."""
from collections import deque
from threading import BoundedSemaphore
import math
import os
import cv2
import numpy as np
from backend.pose_estimator import PoseEstimator
from backend.stg_nf_inference import get_model, STGNFInference, MODEL_ID, SEQ_LEN, MAX_WINDOWS

TARGET_FPS = 15
MAX_SECONDS = 120
VIDEO_SLOT = BoundedSemaphore(1)

class NoPoseWindows(ValueError):
    pass

class VideoBusy(RuntimeError):
    pass

def configured_threshold():
    value = os.getenv('SENTINEL_NLL_THRESHOLD', '').strip()
    if not value:
        return None
    threshold = float(value)
    if not math.isfinite(threshold):
        raise RuntimeError('SENTINEL_NLL_THRESHOLD must be finite')
    return threshold

class WindowAccumulator:
    def __init__(self, stride=6):
        self.stride = stride
        self.tracks = {}
        self.pending = []
        self.results = []
        self.invalid = 0
        self.attempted = 0

    def add(self, frame_index, poses):
        for ident in list(self.tracks):
            if ident not in poses:
                del self.tracks[ident]
        for ident, pose in poses.items():
            last, count, buf = self.tracks.get(ident, (-2, 0, deque(maxlen=SEQ_LEN)))
            if last != frame_index - 1:
                count, buf = 0, deque(maxlen=SEQ_LEN)
            buf.append(pose)
            count += 1
            self.tracks[ident] = (frame_index, count, buf)
            if count >= SEQ_LEN and (count - SEQ_LEN) % self.stride == 0:
                self.attempted += 1
                if self.attempted > MAX_WINDOWS:
                    raise ValueError('Too many pose windows; use a shorter clip')
                seq = np.asarray(buf, dtype=np.float32)
                try:
                    STGNFInference.preprocess([seq])
                except ValueError:
                    self.invalid += 1
                    continue
                start = frame_index - SEQ_LEN + 1
                self.pending.append(({'person_id': ident, 'start_frame': start,
                    'end_frame': frame_index, 'start_sec': round(start/TARGET_FPS,3),
                    'end_sec': round((frame_index+1)/TARGET_FPS,3)}, seq))
        if len(self.pending) >= 16:
            self.flush()

    def flush(self):
        while self.pending:
            batch, self.pending = self.pending[:16], self.pending[16:]
            scores = get_model().predict_batch([seq for _, seq in batch])
            self.results.extend({**meta, 'nll': float(score)} for (meta, _), score in zip(batch, scores))


def analyze_video(path, estimator_factory=PoseEstimator):
    if not VIDEO_SLOT.acquire(blocking=False):
        raise VideoBusy('Another video is being analyzed; retry shortly')
    cap = None
    try:
        cap = cv2.VideoCapture(str(path))
        if not cap.isOpened():
            raise ValueError('Video cannot be decoded. Try H.264 MP4 or WebM.')
        fps = float(cap.get(cv2.CAP_PROP_FPS))
        if not math.isfinite(fps) or fps < TARGET_FPS - 0.1 or fps > 240:
            raise ValueError('Video must have a readable frame rate of at least 15 FPS')
        count = cap.get(cv2.CAP_PROP_FRAME_COUNT)
        if math.isfinite(count) and count > fps * (MAX_SECONDS + 1):
            raise ValueError('Video exceeds 120 seconds; split into shorter clips')
        estimator = estimator_factory()
        accumulator = WindowAccumulator()
        source_idx = -1
        sampled = 0
        pose_frames = 0
        threshold = configured_threshold()
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            source_idx += 1
            if source_idx / fps >= MAX_SECONDS:
                raise ValueError('Video exceeds 120 seconds; split into shorter clips')
            # Sample the nearest available frame at each 15 Hz grid point.
            if source_idx < round(sampled * fps / TARGET_FPS):
                continue
            if source_idx != round(sampled * fps / TARGET_FPS):
                raise ValueError('Video frame sampling failed')
            poses = estimator.extract(frame)
            pose_frames += bool(poses)
            accumulator.add(sampled, poses)
            sampled += 1
        accumulator.flush()
        if not accumulator.results:
            raise NoPoseWindows(f'No valid 24-frame pose sequence ({sampled} sampled frames, {pose_frames} with usable poses). Use a clear full-body video of at least 2 seconds.')
        results = accumulator.results
        peak = max(results, key=lambda w:w['nll'])
        candidates = [] if threshold is None else [w for w in results if w['nll'] >= threshold]
        return {'model_source': MODEL_ID, 'pose_source':'YOLO11n-pose', 'tracker':'ByteTrack',
                'score_type':'nll_bits_per_dimension','anomaly_score':None,'calibrated':False,
                'review_threshold':threshold,'review_candidates':candidates,
                'windows_analyzed':len(results),'invalid_windows':accumulator.invalid,
                'sampled_frames':sampled,'pose_frames':pose_frames,'sample_fps':TARGET_FPS,
                'duration_sec':round((source_idx+1)/fps,3), 'peak':peak,'windows':results}
    finally:
        if cap is not None: cap.release()
        VIDEO_SLOT.release()
