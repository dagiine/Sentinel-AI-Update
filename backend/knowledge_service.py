"""
PoseLift Research Knowledge Base, Retrieval (RAG), and Academic Metrics service.

Merged from `solongo-b/PoseLift-Research/backend` while preserving real STG-NF (Dec04_1858)
inference inside `backend/ai_inference.py`.
"""

from __future__ import annotations

import json
import math
import os
from collections import Counter
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List

BASE_DIR = Path(__file__).resolve().parent
DOCS_PATH = BASE_DIR / "knowledge_base" / "documents.json"
QUESTIONS_PATH = BASE_DIR / "evaluation" / "questions.json"
SUMMARY_PATH = BASE_DIR / "evaluation" / "summary.json"

POSELIFT_ACADEMIC_METRICS: Dict[str, Any] = {
    "positive_class": "Normal",
    "evaluation": "offline academic; original scoring pipeline with Gaussian smoothing",
    "note": "PR-AUC Normal нь accuracy биш; хэвийн ангийг эерэг (positive class) гэж үзсэн үнэлгээ.",
    "dataset": {
        "train_json": 104,
        "train_segments": 11268,
        "test_json": 47,
        "test_segments": 2942,
        "evaluated_frames": 4846,
        "normal_frames": 3312,
        "abnormal_frames": 1534,
        "pose_coverage_pct": 76.78,
        "segment_length": 24,
        "keypoints": 18,
    },
    "models": [
        {
            "model": "STG-NF (Dec04_1858)",
            "dataset": "PoseLift test",
            "frames": 4846,
            "roc_auc": 0.665784,
            "pr_auc_normal": 0.840014,
            "eer": 0.378096,
            "details": "8 epoch · 1321.2s · train stride 6 · test stride 1",
        },
        {
            "model": "Isolation Forest",
            "dataset": "PoseLift test",
            "frames": 4846,
            "roc_auc": 0.654435,
            "pr_auc_normal": 0.829356,
            "eer": 0.411995,
            "details": "12 features · 200 trees · seed 42",
        },
    ],
}


class AIUnavailable(Exception):
    """Raised when Gemini API is unavailable or GEMINI_API_KEY is not configured."""


@lru_cache(maxsize=1)
def load_documents() -> List[Dict[str, str]]:
    if not DOCS_PATH.exists():
        return []
    return json.loads(DOCS_PATH.read_text(encoding="utf-8"))


def _char_ngrams(text: str, low: int = 2, high: int = 4) -> Counter[str]:
    norm = " ".join(text.lower().split())
    counts: Counter[str] = Counter()
    length = len(norm)
    for n in range(low, high + 1):
        for i in range(max(0, length - n + 1)):
            counts[norm[i : i + n]] += 1
    return counts


def _cosine(a: Counter[str], b: Counter[str]) -> float:
    if not a or not b:
        return 0.0
    common = set(a.keys()) & set(b.keys())
    if not common:
        return 0.0
    dot = sum(a[k] * b[k] for k in common)
    norm_a = math.sqrt(sum(v * v for v in a.values()))
    norm_b = math.sqrt(sum(v * v for v in b.values()))
    return dot / (norm_a * norm_b) if norm_a > 0 and norm_b > 0 else 0.0


def retrieve(question: str, limit: int = 4) -> List[Dict[str, Any]]:
    docs = load_documents()
    if not docs or not question.strip():
        return []

    # Prefer scikit-learn TF-IDF if installed, otherwise use pure-Python n-gram cosine similarity.
    try:
        from sklearn.feature_extraction.text import TfidfVectorizer
        from sklearn.metrics.pairwise import cosine_similarity

        corpus = [f"{d.get('keywords', '')} {d.get('text', '')}" for d in docs]
        vectorizer = TfidfVectorizer(analyzer="char", ngram_range=(2, 4))
        matrix = vectorizer.fit_transform(corpus)
        scores = cosine_similarity(vectorizer.transform([question]), matrix)[0]
        ranked = [
            {**docs[i], "score": round(float(scores[i]), 4)}
            for i in scores.argsort()[::-1][:limit]
            if scores[i] > 0
        ]
        return ranked
    except ImportError:
        q_vec = _char_ngrams(question)
        scored = []
        for doc in docs:
            d_vec = _char_ngrams(f"{doc.get('keywords', '')} {doc.get('text', '')}")
            score = _cosine(q_vec, d_vec)
            if score > 0:
                scored.append({**doc, "score": round(score, 4)})
        scored.sort(key=lambda item: item["score"], reverse=True)
        return scored[:limit]


def get_evaluation_questions() -> List[Dict[str, Any]]:
    if not QUESTIONS_PATH.exists():
        return []
    raw = json.loads(QUESTIONS_PATH.read_text(encoding="utf-8"))
    return [{"id": q["id"], "question": q["question"], "source_id": q.get("source_id")} for q in raw]


def get_evaluation_summary() -> Dict[str, Any] | None:
    if not SUMMARY_PATH.exists():
        return None
    return json.loads(SUMMARY_PATH.read_text(encoding="utf-8"))


def get_research_metrics() -> Dict[str, Any]:
    return {
        **POSELIFT_ACADEMIC_METRICS,
        "knowledge_documents": len(load_documents()),
        "rag_evaluation": get_evaluation_summary(),
    }


def ask_knowledge_base(question: str) -> Dict[str, Any]:
    key = os.getenv("GEMINI_API_KEY", "").strip()
    model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip().removeprefix("models/")
    if not key or key == "YOUR_API_KEY":
        raise AIUnavailable("GEMINI_API_KEY тохируулаагүй байна.")

    try:
        import httpx
    except ImportError as exc:
        raise AIUnavailable("httpx сан суугаагүй байна (pip install httpx).") from exc

    docs = retrieve(question, limit=4)
    context = "\n\n".join(f"[{d['id']}] {d['text']}" for d in docs)
    instruction = (
        "Та PoseLift болон Sentinel AI-ийн Монгол хэлтэй судалгааны туслах. "
        "Зөвхөн өгсөн мэдлэгийн сангаар хариул. Мэдээлэл байхгүй бол мэдэхгүй гэж хэл. "
        "Бодит видео, хүн, гэмт хэргийн санааг дүгнэхгүй; оноо нь хулгайн баталгаа биш. "
        "PR-AUC Normal-ийг accuracy гэж бүү нэрлэ. Хариултаа товч, эх сурвалжийн [id]-тай өг."
    )

    try:
        response = httpx.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
            headers={"x-goog-api-key": key},
            json={
                "system_instruction": {"parts": [{"text": instruction}]},
                "contents": [
                    {
                        "role": "user",
                        "parts": [{"text": f"Мэдлэгийн сан:\n{context}\n\nАсуулт:\n{question}"}],
                    }
                ],
            },
            timeout=60,
        )
        response.raise_for_status()
        parts = response.json()["candidates"][0]["content"]["parts"]
        answer = "\n".join(p["text"] for p in parts if "text" in p and not p.get("thought")).strip()
        if not answer:
            raise AIUnavailable("Gemini хоосон хариулт өглөө.")
    except httpx.HTTPStatusError as exc:
        raise AIUnavailable(
            f"Gemini HTTP {exc.response.status_code}. API key, model нэр эсвэл quota-г шалгана уу."
        ) from None
    except (httpx.RequestError, KeyError, IndexError, ValueError):
        raise AIUnavailable("Gemini холболт эсвэл хариултын формат алдаатай байна.") from None

    return {
        "answer": answer,
        "model": model,
        "retrieved_sources": [
            {"id": d["id"], "source": d["source"], "score": d["score"]} for d in docs
        ],
    }
