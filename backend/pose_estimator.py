"""YOLO11n-pose supplies COCO17 joints only; ByteTrack keeps tracks separate."""
import os
import numpy as np

class PoseEstimator:
    def __init__(self):
        from ultralytics import YOLO
        weights = os.getenv('SENTINEL_POSE_WEIGHTS', 'yolo11n-pose.pt')
        self.model = YOLO(weights, task='pose')
        self.device = os.getenv('SENTINEL_POSE_DEVICE', 'cpu')

    def extract(self, frame):
        result = self.model.track(frame, persist=True, tracker='bytetrack.yaml',
            device=self.device, imgsz=640, conf=0.15, verbose=False)[0]
        if result.boxes is None or result.boxes.id is None or result.keypoints is None:
            return {}
        ids = result.boxes.id.int().cpu().numpy()
        points = result.keypoints.data.cpu().numpy()
        output = {}
        for ident, pose in zip(ids, points):
            if pose.shape != (17, 3) or not np.isfinite(pose).all():
                continue
            # STG-NF was trained without confidence channels. Reject missing joints;
            # never turn absent coordinates into artificial motion.
            if (pose[:, 2] < 0.05).any() or (pose[:, 2] > 1).any() or (pose[:, :2] <= 0).any():
                continue
            if (pose[[5,6,11,12], 2] < 0.25).any():
                continue
            output[str(int(ident))] = pose.astype(np.float32)
        return output
