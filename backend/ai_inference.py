"""Raw camera preview is independent of pose-only STG-NF inference."""
from threading import Lock

class AIInferenceManager:
    def __init__(self):
        self._lock = Lock()
        self._connected = set()

    @staticmethod
    def _status(camera_id, connected):
        return {'camera_id':camera_id,'analysis_running':False,
                'analysis_status':'Pose keypoints шаардлагатай' if connected else 'Камер холбогдоогүй',
                'anomaly_score':None,'risk_level':None,'explanation':'STG-NF нь RGB кадр хүлээн авахгүй. /api/ml/predict ашиглана.',
                'updated_at':None,'model_source':'Dec04_1858','is_demo':False,'frames_processed':0}

    def mark_camera_connected(self,camera_id):
        with self._lock:
            self._connected.add(camera_id)
        return self._status(camera_id,True)

    def mark_camera_disconnected(self,camera_id):
        with self._lock:
            self._connected.discard(camera_id)
        return self._status(camera_id,False)

    def start_analysis(self,camera_id,camera_connected):
        return False,'RGB камераас STG-NF ажиллахгүй. Бэлэн COCO17 pose өгөгдлийг /api/ml/predict рүү илгээнэ үү.',self._status(camera_id,camera_connected)

    def stop_analysis(self,camera_id,camera_connected):
        return True,'Шинжилгээ идэвхгүй.',self._status(camera_id,camera_connected)

    def process_frame(self,camera_id,gray_downsampled):
        # The WebRTC stream stays operational but never produces fabricated scores.
        return None,False

    def get_status(self,camera_id,camera_connected):
        return self._status(camera_id,camera_connected)
