"""
Sentinel AI — Python FastAPI Backend Server.

Local dev run:
    pip install -r backend/requirements.txt
    uvicorn backend.server:app --reload --port 8000

Then optionally point the Node.js proxy to it via:
    PYTHON_BACKEND_URL=http://127.0.0.1:8000
"""

from __future__ import annotations

from typing import Dict, List

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .ai_inference import (
    STG_NF_MODEL_ID,
    STG_NF_NUM_JOINTS_18,
    STG_NF_SEQ_LEN,
    load_weights,
    score_person_tracks,
)
from .knowledge_service import (
    AIUnavailable,
    ask_knowledge_base,
    get_evaluation_questions,
    get_research_metrics,
    load_documents,
    retrieve,
)

app = FastAPI(
    title="Sentinel AI Python Backend",
    description=(
        "PoseLift өгөгдөлд суурилсан STG-NF (Dec04_1858) сэжигтэй үйлдэл илрүүлэлт "
        "болон RAG мэдлэгийн сангийн FastAPI сервер."
    ),
    version="1.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


class ScorePosesRequest(BaseModel):
    tracks: Dict[str, List[List[List[float]]]] = Field(
        ...,
        description=(
            "Person ID -> list of frames -> 17 COCO keypoints [x, y, confidence]. "
            f"Each person needs at least {STG_NF_SEQ_LEN} frames."
        ),
    )
    sample_fps: float = Field(default=15.0, gt=0.5, le=60.0)
    video_width: int = Field(default=856, gt=0)
    video_height: int = Field(default=480, gt=0)
    stride: int = Field(default=4, ge=1, le=24)


class QuestionRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)


@app.get("/health")
def health() -> dict[str, object]:
    layers = load_weights()
    return {
        "status": "ok",
        "model": STG_NF_MODEL_ID,
        "layers": len(layers),
        "ml_inference_ready": True,
        "knowledge_documents": len(load_documents()),
    }


@app.get("/api/model-info")
def model_info() -> dict[str, object]:
    layers = load_weights()
    return {
        "model_id": STG_NF_MODEL_ID,
        "sequence_length": STG_NF_SEQ_LEN,
        "num_joints": STG_NF_NUM_JOINTS_18,
        "flow_layers": len(layers),
        "risk_thresholds": {
            "high": {"ai_prob": 0.70, "nll": 2.55},
            "medium": {"ai_prob": 0.52, "nll": 2.32},
        },
        "signals": [
            "concealment",
            "shelf_reach",
            "look_around",
            "crouch",
            "abrupt_motion",
        ],
    }


@app.post("/api/score-poses")
def score_poses(payload: ScorePosesRequest) -> dict[str, object]:
    if not payload.tracks:
        raise HTTPException(status_code=400, detail="tracks dictionary must not be empty.")
    try:
        return score_person_tracks(
            tracks=payload.tracks,
            sample_fps=payload.sample_fps,
            vid_width=payload.video_width,
            vid_height=payload.video_height,
            stride=payload.stride,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.get("/api/metrics")
def metrics() -> dict[str, object]:
    return get_research_metrics()


@app.post("/api/retrieve")
def retrieve_sources(body: QuestionRequest) -> dict[str, object]:
    return {"sources": retrieve(body.question)}


@app.get("/api/evaluation/questions")
def evaluation_questions() -> dict[str, object]:
    return {"questions": get_evaluation_questions()}


@app.post("/api/chat")
def chat_rag(body: QuestionRequest) -> dict[str, object]:
    try:
        return ask_knowledge_base(body.question)
    except AIUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from None
