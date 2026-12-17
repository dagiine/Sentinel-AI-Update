"""Pose and video inference endpoints. No anomaly classifier fallback."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from typing import Any
from backend.stg_nf_inference import get_model, analyze_tracks, MODEL_ID

router = APIRouter(prefix='/api/ml', tags=['STG-NF only'])

class PoseRequest(BaseModel):
    sequence: list

class ClipRequest(BaseModel):
    tracks: dict[str, Any]
    stride: int = Field(default=6, ge=1, le=24)

@router.get('/health')
def health():
    try:
        get_model()
        return {'status':'ready','model_source':MODEL_ID,'input_shape':[24,17,3], 'calibrated':False}
    except Exception as e:
        raise HTTPException(503, detail='STG-NF checkpoint could not be loaded') from e

@router.post('/predict')
def predict(body: PoseRequest):
    try:
        # Validate before inference; no pseudo-keypoints.
        nll = get_model().predict(body.sequence)
        return {'model_source':MODEL_ID, 'nll':nll,'score_type':'nll_bits_per_dimension','anomaly_score':None,'calibrated':False}
    except (TypeError, ValueError) as e:
        raise HTTPException(422,detail=str(e)) from e
    except Exception as e:
        raise HTTPException(503,detail='STG-NF inference unavailable') from e

@router.post('/analyze-tracks')
def analyze(body: ClipRequest):
    try:
        return analyze_tracks(body.tracks, body.stride)
    except (TypeError, ValueError) as e:
        raise HTTPException(422,detail=str(e)) from e
    except Exception as e:
        raise HTTPException(503,detail='STG-NF inference unavailable') from e

# Binary uploads; temporary video is removed on success or failure.
from pathlib import Path
from tempfile import TemporaryDirectory
from fastapi import Request
from starlette.concurrency import run_in_threadpool
from backend.video_analysis import analyze_video, VideoBusy

@router.post('/analyze-video')
async def analyze_uploaded_video(request: Request):
    limit = 100 * 1024 * 1024
    if request.headers.get('content-type','').split(';')[0] != 'application/octet-stream':
        raise HTTPException(415, detail='Send raw video bytes as application/octet-stream')
    suffix = request.query_params.get('ext', 'mp4').lower()
    if suffix not in {'mp4','webm','mov','avi','mkv'}:
        raise HTTPException(415, detail='Unsupported video extension')
    with TemporaryDirectory(prefix='sentinel-video-') as tmp:
        path = Path(tmp) / ('upload.' + suffix)
        size = 0
        with path.open('wb') as handle:
            async for chunk in request.stream():
                size += len(chunk)
                if size > limit:
                    raise HTTPException(413, detail='Maximum video size is 100 MB')
                handle.write(chunk)
        if size == 0:
            raise HTTPException(422, detail='Empty video')
        try:
            return await run_in_threadpool(analyze_video, path)
        except ValueError as exc:
            raise HTTPException(422, detail=str(exc)) from exc
        except VideoBusy as exc:
            raise HTTPException(429, detail=str(exc)) from exc
        except Exception as exc:
            import logging
            logging.getLogger(__name__).exception('Video inference failed')
            raise HTTPException(503, detail='Video inference unavailable; check Python console, dependencies and pose weights') from exc
