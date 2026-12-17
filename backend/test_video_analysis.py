"""Integration tests: real OpenCV decoding and STG-NF; injected pose fixture, not YOLO."""
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import cv2
import numpy as np
from fastapi.testclient import TestClient
from backend.ml_server import app
from backend.stg_nf_inference import iter_windows, get_model
from backend.video_analysis import analyze_video, WindowAccumulator

class VideoTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        path = Path(__file__).resolve().parents[1]/'PoseLift/pose/test/02_0322_alphapose_tracked_person.json'
        _, cls.sequence = next(iter_windows(json.loads(path.read_text(),parse_constant=lambda _:None)))

    def test_two_tracks_and_gap(self):
        a=WindowAccumulator()
        for i,p in enumerate(self.sequence):
            a.add(i,{'a':p,'b':p} if i!=12 else {'a':p})
        a.flush()
        self.assertEqual([w['person_id'] for w in a.results],['a'])
        self.assertAlmostEqual(a.results[0]['nll'],get_model().predict(self.sequence),places=5)
        self.assertEqual(a.results[0]['end_sec'],1.6)

    def test_binary_video_api(self):
        sequence=self.sequence
        class FixturePose:
            def __init__(self): self.i=0
            def extract(self,frame):
                self.assert_frame(frame)
                p=sequence[self.i];self.i+=1
                return {'7':p,'9':p}
            @staticmethod
            def assert_frame(frame): assert frame.shape==(64,64,3)
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'fixture.avi'
            writer=cv2.VideoWriter(str(path),cv2.VideoWriter_fourcc(*'MJPG'),30,(64,64))
            self.assertTrue(writer.isOpened())
            for _ in range(48): writer.write(np.zeros((64,64,3),np.uint8))
            writer.release()
            with patch('backend.stg_nf_api.analyze_video',side_effect=lambda p:analyze_video(p,FixturePose)), patch.dict(os.environ,{'SENTINEL_NLL_THRESHOLD':''}):
                result=TestClient(app).post('/api/ml/analyze-video?ext=avi',content=path.read_bytes(),headers={'content-type':'application/octet-stream'})
            self.assertEqual(result.status_code,200,result.text)
            data=result.json();self.assertEqual(data['sampled_frames'],24);self.assertEqual(data['windows_analyzed'],2)
            self.assertEqual({w['person_id'] for w in data['windows']},{'7','9'})
            self.assertAlmostEqual(data['peak']['nll'],get_model().predict(sequence),places=5)
            self.assertIsNone(data['review_threshold'])

    def test_bad_video(self):
        c=TestClient(app)
        self.assertEqual(c.post('/api/ml/analyze-video',content=b'not video',headers={'content-type':'application/octet-stream'}).status_code,422)
        self.assertEqual(c.post('/api/ml/analyze-video',json={}).status_code,415)

if __name__=='__main__': unittest.main()
