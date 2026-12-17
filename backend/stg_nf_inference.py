"""Only the supplied STG-NF checkpoint; no pose detector or fallback model."""
from __future__ import annotations
import argparse
import json
import sys
from pathlib import Path
from threading import Lock
from functools import lru_cache
import numpy as np
import torch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'research' / 'STG-NF'))
from models.STG_NF.model_pose import STG_NF
from dataset import keypoints17_to_coco18
from utils.data_utils import normalize_pose

MODEL_DIR = ROOT / 'backend' / 'models' / 'stg_nf'
MODEL_ID = 'Dec04_1858'
SEQ_LEN = 24
MAX_WINDOWS = 2048

class STGNFInference:
    def __init__(self):
        args = json.loads((MODEL_DIR / 'args.json').read_text())
        if args['seg_len'] != SEQ_LEN or args['model_confidence'] or args['headless'] or not args['global_pose_segs']:
            raise RuntimeError('Incompatible checkpoint configuration')
        self.device = 'cpu'
        # Small graph model: avoid excessive CPU thread overhead.
        torch.set_num_threads(min(4, torch.get_num_threads()))
        self.model = STG_NF(pose_shape=(2, SEQ_LEN, 18), hidden_channels=args['model_hidden_dim'],
            K=args['K'], L=args['L'], R=args['R'], actnorm_scale=1.0,
            flow_permutation=args['flow_permutation'], flow_coupling='affine', LU_decomposed=True,
            learn_top=False, edge_importance=args['edge_importance'],
            temporal_kernel_size=args['temporal_kernel'], strategy=args['adj_strategy'],
            max_hops=args['max_hops'], device=self.device)
        with torch.serialization.safe_globals([argparse.Namespace]):
            checkpoint = torch.load(MODEL_DIR / f'{MODEL_ID}__checkpoint.pth.tar',
                map_location=self.device, weights_only=True)
        self.model.load_state_dict(checkpoint['state_dict'], strict=True)
        self.model.set_actnorm_init()
        self.model.to(self.device).eval()
        self.lock = Lock()

    @staticmethod
    def preprocess(windows):
        data = np.asarray(windows, dtype=np.float32)
        if data.ndim != 4 or data.shape[1:] != (SEQ_LEN, 17, 3) or len(data) == 0:
            raise ValueError('Expected (N,24,17,3), COCO17 x,y,confidence')
        if not np.isfinite(data).all():
            raise ValueError('Non-finite keypoints')
        if (data[..., 2] < 0).any() or (data[..., 2] > 1).any():
            raise ValueError('Confidence must be in [0,1]')
        pose = keypoints17_to_coco18(data)
        if (pose[..., 1].std(axis=(1,2)) <= 1e-6).any():
            raise ValueError('Degenerate pose: zero vertical variation')
        # Exactly the default resolution and normalization used by training loader.
        pose = normalize_pose(pose, vid_res=[856, 480])
        x = np.ascontiguousarray(pose[..., :2].transpose(0,3,1,2), dtype=np.float32)
        if not np.isfinite(x).all():
            raise ValueError('Invalid normalized pose')
        return torch.from_numpy(x)

    @torch.inference_mode()
    def predict_batch(self, windows):
        x = self.preprocess(windows)
        with self.lock:
            _, nll = self.model(x, label=torch.ones(len(x), device=self.device))
        if not torch.isfinite(nll).all():
            raise RuntimeError('STG-NF returned non-finite NLL')
        return nll.cpu().tolist()

    def predict(self, sequence):
        return float(self.predict_batch([sequence])[0])

@lru_cache(maxsize=1)
def get_model():
    return STGNFInference()

def iter_windows(tracks, stride=6):
    """Real consecutive frames of a single track; skip gaps, never invent points."""
    if not isinstance(tracks, dict) or not tracks:
        raise ValueError('Expected PoseLift {person_id: {frame_id: {keypoints: [...]}}}')
    if not isinstance(stride, int) or isinstance(stride, bool) or not 1 <= stride <= 24:
        raise ValueError('stride must be an integer from 1 to 24')
    for person_id, frames in tracks.items():
        if isinstance(frames, list):
            merged = {}
            for entry in frames:
                if not isinstance(entry, dict) or merged.keys() & entry.keys():
                    raise ValueError('Invalid or duplicate frame records')
                merged.update(entry)
            frames = merged
        if not isinstance(frames, dict):
            raise ValueError('Invalid track frames')
        try:
            ordered = sorted((int(k), v) for k,v in frames.items())
        except (ValueError, TypeError) as e:
            raise ValueError('Frame IDs must be integers') from e
        if len({k for k,_ in ordered}) != len(ordered):
            raise ValueError('Duplicate numeric frame IDs')
        for i in range(0, len(ordered)-SEQ_LEN+1, stride):
            window = ordered[i:i+SEQ_LEN]
            start, end = window[0][0], window[-1][0]
            if end-start != SEQ_LEN-1:
                continue
            try:
                values = np.asarray([v['keypoints'] for _,v in window], dtype=np.float32).reshape(SEQ_LEN,17,3)
            except (ValueError, TypeError, KeyError) as e:
                raise ValueError('Each frame needs 51 COCO17 keypoint values') from e
            yield {'person_id': str(person_id), 'start_frame': start, 'end_frame': end}, values

def analyze_tracks(tracks, stride=6):
    windows = []
    meta = []
    for m, seq in iter_windows(tracks, stride):
        if len(windows) >= MAX_WINDOWS:
            raise ValueError(f'Maximum {MAX_WINDOWS} windows per request; split clip or increase stride')
        # Skip degenerate/invalid windows, report counts; never replace them.
        windows.append(seq)
        meta.append(m)
    if not windows:
        raise ValueError('No complete 24-frame consecutive pose window')
    valid = []
    for m, seq in zip(meta,windows):
        try:
            STGNFInference.preprocess([seq])
        except ValueError:
            continue
        valid.append((m,seq))
    if not valid:
        raise ValueError('No valid pose windows')
    model = get_model()
    results = []
    for i in range(0,len(valid),16):
        batch = valid[i:i+16]
        scores = model.predict_batch([seq for _,seq in batch])
        results.extend({**m,'nll':float(score)} for (m,_),score in zip(batch,scores))
    peak = max(results,key=lambda r:r['nll'])
    return {'model_source': MODEL_ID, 'score_type':'nll_bits_per_dimension',
            'anomaly_score':None, 'windows_analyzed':len(results),
            'invalid_windows':len(windows)-len(results), 'peak':peak,
            'windows':results, 'calibrated':False}
