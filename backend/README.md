# Sentinel AI — Python Backend (`backend/`)

Энэ хавтас нь **PoseLift + STG-NF (`Dec04_1858`)** загварын Python дээрх бүрэн ажиллагаатай хөгжүүлэлтийн backend юм. Одоогийн вэб интерфэйсийн хөтөч дээрх `src/lib/stgNfEngine.ts` хөдөлгүүртэй математик талаасаа яг ижил үр дүн (`NLL`, `AI %`, `risk_level`, дохионууд) гаргадаг.

## Бүтэц

- `ai_inference.py` — COCO-17 → OpenPose-18 хөрвүүлэлт, 8 давхар normalizing flow (`Dec04_1858`) NLL тооцоололт, 5 дохио (`concealment`, `shelf_reach`, `look_around`, `crouch`, `abrupt_motion`) ба эрсдэлийн үнэлгээ.
- `knowledge_service.py` — `solongo-b/PoseLift-Research/backend`-аас нэгтгэсэн PoseLift RAG мэдлэгийн сангийн хайлт (TF-IDF + fallback n-gram), академик метрик, Gemini Q&A.
- `knowledge_base/documents.json` — PoseLift судалгааны 10 баримт (`overview`, `dataset`, `config`, `models`, `metrics`, `additional`, `labels`, `limitations`, `safety`, `handover`).
- `evaluation/` — RAG үнэлгээний 20 асуулт (`questions.json`) болон үр дүн (`summary.json`).
- `models/stg_nf_dec04_1858_weights.json` — `Dec04_1858` загварын бодит жингийн JSON файл.
- `server.py` — FastAPI REST сервер (`/health`, `/api/model-info`, `/api/score-poses`, `/api/metrics`, `/api/retrieve`, `/api/evaluation/questions`, `/api/chat`).
- `requirements.txt` — шаардлагатай болон нэмэлт (PyTorch / OpenCV / NumPy) сангууд.

## Ажиллуулах заавар (Локал орчин)

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.server:app --reload --port 8000
```

Шалгах:
- `http://127.0.0.1:8000/health`
- `http://127.0.0.1:8000/docs` (Swagger UI)
- Node.js сервер (`server.ts`) нь `/api/python/*` хүсэлтийг `PYTHON_BACKEND_URL` (анхдагч нь `http://127.0.0.1:8000`) хаяг руу автоматаар дамжуулна.

## Өргөтгөх санаа

- Видеоноос шууд үе мөч татахын тулд `opencv-python` + YOLO-Pose / RTMPose / MoveNet нэмээд гарсан COCO-17 дарааллыг `score_person_tracks(...)` функцэд дамжуулна.
- Шинэ `.pth.tar` эсвэл ONNX загвар сургавал `models/` хавтсанд хадгалж `ai_inference.py`-аас ачаална.
