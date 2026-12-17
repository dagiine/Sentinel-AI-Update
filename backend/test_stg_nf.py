"""Run from root: python -m backend.test_stg_nf"""
import json
import unittest
from pathlib import Path
from fastapi.testclient import TestClient
from backend.ml_server import app
from backend.stg_nf_inference import iter_windows, get_model
from backend.ai_inference import AIInferenceManager

class TestSTGNF(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)
        root=Path(__file__).resolve().parents[1]
        path=root/'PoseLift/pose/test/02_0322_alphapose_tracked_person.json'
        cls.tracks=json.loads(path.read_text(),parse_constant=lambda _:None)
        cls.meta,cls.seq=next(iter_windows(cls.tracks))

    def test_checkpoint_and_preprocessing(self):
        self.assertEqual(tuple(get_model().preprocess([self.seq]).shape),(1,2,24,18))
        response=self.client.post('/api/ml/predict',json={'sequence':self.seq.tolist()})
        self.assertEqual(response.status_code,200)
        self.assertAlmostEqual(response.json()['nll'],1.9063777923583984,places=4)
        self.assertIsNone(response.json()['anomaly_score'])

    def test_clip(self):
        response=self.client.post('/api/ml/analyze-tracks',json={'tracks':self.tracks})
        self.assertEqual(response.status_code,200)
        result=response.json()
        self.assertEqual(result['windows_analyzed'],2)
        self.assertEqual(result['invalid_windows'],2)
        self.assertAlmostEqual(result['peak']['nll'],1.9555821418762207,places=4)

    def test_no_fallback(self):
        self.assertEqual(self.client.post('/api/ml/predict',json={'sequence':[[0]]}).status_code,422)
        self.assertEqual(AIInferenceManager().process_frame('CAM-MOBILE',[[0]]),(None,False))
        self.assertEqual(self.client.get('/api/ml/health').json()['model_source'],'Dec04_1858')

if __name__=='__main__': unittest.main()
