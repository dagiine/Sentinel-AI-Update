"""
SENTINEL AI — TeCSAR-UNCC/PoseLift Өгөгдөл Дээр Загвар Сургах ба .ONNX Экспортлох Скрипт
======================================================================================

Энэ скрипт нь анхан шатны хөгжүүлэгч ч шууд ажиллуулж ойлгоход хялбар байдлаар бичигдсэн:
  1. TeCSAR-UNCC/PoseLift өгөгдлийн сангаас хүний үе мөчний (18 keypoint, XYC формат)
     дараалал болон frame-level `.npy` шошгыг (0 = хэвийн, 1 = сэжигтэй/хулгай) уншина.
  2. 24 кадр бүхий гулсах цонх (sliding window -> shape: (2, 24, 18)) үүсгэнэ.
  3. Хүний хөдөлгөөний 6 үндсэн шинж чанар (гарын хурд, мөрний эргэлт, их биеийн
     налуу г.м) тооцоолж Logistic Regression болон Random Forest загвар сургана.
  4. PoseLift 24x18 keypoint дарааллыг шууд ангилах PyTorch Neural Network загвар сургана.
  5. Бүх 3 загварыг `.onnx` файл болгон хадгалж, `onnxruntime`-аар шалгана.

Хэрхэн ажиллуулах вэ?
  # 1) Хамааралтай сангуудыг суулгах:
  pip install -r backend/requirements-train.txt

  # 2) Бодит PoseLift өгөгдөлгүйгээр туршилтын өгөгдлөөр шалгах:
  python backend/train_poselift.py --demo

  # 3) GitHub-аас татсан TeCSAR-UNCC/PoseLift өгөгдөл дээр сургах:
  git clone https://github.com/TeCSAR-UNCC/PoseLift.git data/PoseLift
  python backend/train_poselift.py --pose-dir data/PoseLift/PoseLift_data/train --label-dir data/PoseLift/PoseLift_data/test_labels

Гарах файлууд (backend/models/ хавтсанд):
  - poselift_logreg.onnx      (Logistic Regression загвар)
  - poselift_rf.onnx          (Random Forest загвар)
  - poselift_classifier.onnx  (PoseLift Keypoint загвар — `backend/ai_inference.py`-тай шууд нийцнэ)
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import pickle
import re
import sys
from typing import Any, Dict, List, Tuple

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.metrics import accuracy_score, f1_score, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset

# PoseLift бүтцийн тогтмолууд (`backend/ai_inference.py`-тай ижил)
SEQ_LEN = 24       # Нэг цонхонд авах кадрын тоо
NUM_JOINTS = 18    # COCO / OpenPose биеийн 18 цэг
NUM_COORDS = 2     # Зөвхөн (X, Y) координат

# 18 цэгийн гол индексүүд (OpenPose / PoseLift COCO бүтэц)
IDX_NECK = 1
IDX_R_SHOULDER = 2
IDX_L_SHOULDER = 5
IDX_R_WRIST = 4
IDX_L_WRIST = 7
IDX_R_HIP = 8
IDX_L_HIP = 11


# =============================================================================
# АЛХАМ 1: PoseLift Өгөгдөл Унших (Бодит файл эсвэл Demo өгөгдөл)
# =============================================================================
def load_pose_file(path: Path) -> Any:
    """JSON эсвэл Pickle (.pkl) хэлбэрийн PoseLift файлыг уншина."""
    if path.suffix.lower() == ".json":
        with path.open("r", encoding="utf-8") as f:
            return json.load(f)
    with path.open("rb") as f:
        return pickle.load(f)


def _parse_frame_index(frame_key: Any) -> int | None:
    """'0', 'frame0', '0012.jpg' гэх мэт кадрын нэрээс тоон индексийг нь авна."""
    m = re.search(r"\d+", str(frame_key))
    return int(m.group(0)) if m else None


def _extract_xy_18(kp_raw: Any) -> np.ndarray | None:
    """18 эсвэл 17 цэгтэй XYC/XY жагсаалтыг (18, 2) хэлбэрт хөрвүүлнэ."""
    arr = np.asarray(kp_raw, dtype=np.float32).flatten()
    if arr.size >= NUM_JOINTS * 3:
        return arr[: NUM_JOINTS * 3].reshape(NUM_JOINTS, 3)[:, :2]
    if arr.size >= NUM_JOINTS * 2:
        return arr[: NUM_JOINTS * 2].reshape(NUM_JOINTS, 2)
    # Зарим PoseLift/AlphaPose файл 17 цэгтэй (COCO-17) байвал 18 дахь цэгийг (Neck) нэмж тэгшитгэнэ
    if arr.size >= 17 * 3:
        xy17 = arr[: 17 * 3].reshape(17, 3)[:, :2]
        neck = 0.5 * (xy17[5] + xy17[6])
        return np.vstack([xy17[0:1], neck[None, :], xy17[1:17]]).astype(np.float32)
    if arr.size >= 17 * 2:
        xy17 = arr[: 17 * 2].reshape(17, 2)
        neck = 0.5 * (xy17[5] + xy17[6])
        return np.vstack([xy17[0:1], neck[None, :], xy17[1:17]]).astype(np.float32)
    return None


def parse_person_tracks(raw_data: Any) -> Dict[str, Dict[int, np.ndarray]]:
    """
    PoseLift файлын өөр өөр бүтцийг нэг ижил формат руу хөрвүүлнэ:
      Буцаах бүтэц: { person_id: { frame_idx: np.ndarray(shape=(18, 2)) } }
    """
    tracks: Dict[str, Dict[int, np.ndarray]] = {}
    if not isinstance(raw_data, dict):
        return tracks

    for outer_key, outer_val in raw_data.items():
        if not isinstance(outer_val, dict):
            continue

        # Төрөл А: { person_id: { frame_id: {"keypoints": [...]} эсвэл [x,y,c,...] } }
        first_inner = next(iter(outer_val.values()), None)
        if isinstance(first_inner, (dict, list)):
            pid = str(outer_key)
            tracks.setdefault(pid, {})
            for frame_key, frame_val in outer_val.items():
                fidx = _parse_frame_index(frame_key)
                if fidx is None:
                    continue

                kp_raw = frame_val.get("keypoints") if isinstance(frame_val, dict) else frame_val
                if kp_raw is None:
                    continue
                xy = _extract_xy_18(kp_raw)
                if xy is not None:
                    tracks[pid][fidx] = xy

    return tracks


def normalize_pose_window(window_txj2: np.ndarray) -> np.ndarray:
    """
    Камерын байрлал, хүний өндөр өөр байсан ч загвар сайн сурахын тулд
    координатыг 0..1 хооронд нормчилно. Хэлбэр: (24, 18, 2) -> (2, 24, 18).
    """
    w = window_txj2.astype(np.float32).copy()
    valid = (np.abs(w[..., 0]) + np.abs(w[..., 1])) > 1e-5
    if np.any(valid):
        mean_x = float(w[..., 0][valid].mean())
        mean_y = float(w[..., 1][valid].mean())
        std_xy = float(max(1e-3, np.std(w[valid])))
        w[..., 0] = np.where(valid, (w[..., 0] - mean_x) / std_xy, 0.0)
        w[..., 1] = np.where(valid, (w[..., 1] - mean_y) / std_xy, 0.0)

    # PyTorch / `ai_inference.py` формат: (Channels=2, Time=24, Joints=18)
    return np.transpose(w, (2, 0, 1))


def _strip_pose_suffix(stem: str) -> str:
    return re.sub(
        r"(_alphapose_tracked_person|_tracked_person|_keypoints|_pose)$",
        "",
        stem,
        flags=re.IGNORECASE,
    )


def _find_label_file(pf: Path, npy_files: List[Path]) -> Path | None:
    """Pose JSON файлын нэрийг gt/test_frame_mask доторх .npy файлтай олон аргаар тааруулна."""
    if not npy_files:
        return None

    clean_stem = _strip_pose_suffix(pf.stem).lower()
    raw_stem = pf.stem.lower()

    # 1) Яг ижил нэртэй .npy хайх
    for nf in npy_files:
        nstem = nf.stem.lower()
        if nstem in (raw_stem, clean_stem):
            return nf

    # 2) _mask / _gt дагаврыг хасаж тулгах
    for nf in npy_files:
        nclean = re.sub(r"(_frame_mask|_mask|_gt|_label)$", "", nf.stem.lower())
        if nclean == clean_stem or clean_stem in nclean or nclean in clean_stem:
            return nf

    # 3) Тоон кодоор тулгах (жишээ нь 01_001_...json <-> 01_0001.npy)
    p_nums = tuple(int(x) for x in re.findall(r"\d+", clean_stem))
    if p_nums:
        num_matches = [
            nf for nf in npy_files
            if tuple(int(x) for x in re.findall(r"\d+", nf.stem)) == p_nums
        ]
        if len(num_matches) == 1:
            return num_matches[0]

    return None


def load_real_poselift_dataset(
    pose_dir: Path,
    label_dir: Path | None = None,
    stride: int = 6,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    TeCSAR-UNCC/PoseLift хавтаснаас 24 кадртай цонхууд болон 0/1 шошго бэлтгэнэ.
    """
    if not pose_dir.exists():
        raise FileNotFoundError(
            f"'{pose_dir}' хавтас олдсонгүй.\n"
            "  1) Эхлээд PoseLift датасетийг татна уу: git clone https://github.com/TeCSAR-UNCC/PoseLift.git PoseLift\n"
            "  2) Эсвэл бодит өгөгдөлгүйгээр шууд турших бол: py -3.14 backend/train_poselift.py --demo"
        )

    pose_files = sorted(list(pose_dir.rglob("*.json")) + list(pose_dir.rglob("*.pkl")))
    if not pose_files:
        raise FileNotFoundError(
            f"'{pose_dir}' дотор .json эсвэл .pkl өгөгдлийн файл олдсонгүй.\n"
            "  Зөв хавтас заасан эсэхээ шалгана уу (жишээ нь PoseLift/pose эсвэл PoseLift/pose/train)."
        )

    # Хэрэв --label-dir заагаагүй эсвэл олдохгүй бол ойролцоох gt/labels хавтсыг автоматаар шалгана
    npy_files: List[Path] = []
    if label_dir and label_dir.exists():
        npy_files = sorted(label_dir.rglob("*.npy"))
    else:
        for auto_dir in (pose_dir.parent / "gt", pose_dir.parent / "labels", pose_dir / "gt"):
            if auto_dir.exists():
                npy_files = sorted(auto_dir.rglob("*.npy"))
                if npy_files:
                    label_dir = auto_dir
                    break

    print(f"  Олдсон pose файл: {len(pose_files)} (жишээ: {[p.name for p in pose_files[:2]]})")
    print(f"  Олдсон .npy шошго: {len(npy_files)} (жишээ: {[n.name for n in npy_files[:2]]})")

    windows: List[np.ndarray] = []
    labels: List[int] = []
    matched_npy_count = 0

    for pf in pose_files:
        tracks = parse_person_tracks(load_pose_file(pf))
        if not tracks:
            continue

        frame_labels: np.ndarray | None = None
        matched_npy = _find_label_file(pf, npy_files)
        if matched_npy is not None and matched_npy.exists():
            frame_labels = np.load(matched_npy).astype(int).flatten()
            matched_npy_count += 1

        # Хэрэв файлын зам эсвэл нэр дээр shoplift/anom орсон бөгөөд .npy байхгүй бол 1 гэж үзнэ
        path_lower = str(pf).lower()
        default_label = 1 if any(k in path_lower for k in ("shoplift", "anom", "theft")) else 0

        for frame_map in tracks.values():
            f_ids = sorted(frame_map.keys())
            if len(f_ids) < SEQ_LEN:
                continue

            for start in range(0, len(f_ids) - SEQ_LEN + 1, stride):
                chunk_ids = f_ids[start : start + SEQ_LEN]
                seq_txj2 = np.stack([frame_map[fid] for fid in chunk_ids], axis=0)
                windows.append(normalize_pose_window(seq_txj2))

                if frame_labels is not None:
                    valid_idx = [fid for fid in chunk_ids if 0 <= fid < len(frame_labels)]
                    # 24 кадр дотор дор хаяж ~15% (4+ кадр) нь 1 байвал сэжигтэй цонх гэж үзнэ
                    y = 1 if (valid_idx and (frame_labels[valid_idx] > 0).mean() >= 0.15) else 0
                else:
                    y = default_label
                labels.append(y)

    if not windows:
        raise RuntimeError("Хангалттай урттай (24+ кадр) хүний траектори олдсонгүй.")

    y_arr = np.asarray(labels, dtype=np.int64)
    print(f"  .npy шошготой таарсан файл: {matched_npy_count}/{len(pose_files)}")
    print(f"  Шошгын тархалт -> Хэвийн (0): {int((y_arr == 0).sum())} | Сэжигтэй (1): {int((y_arr == 1).sum())}")
    return np.stack(windows, axis=0), y_arr


def add_synthetic_anomalies_from_normal(
    X_normal: np.ndarray,
    seed: int = 42,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Зөвхөн хэвийн (train) өгөгдөл байгаа үед бодит PoseLift траектори дээр
    огцом гар/мөрний хөдөлгөөн нэмж сэжигтэй (1) жишээ үүсгэнэ.
    """
    rng = np.random.default_rng(seed)
    n = len(X_normal)
    X_anom = X_normal.copy()
    t = np.linspace(0.0, 1.0, SEQ_LEN, dtype=np.float32)[None, :]
    burst = np.sin(t * np.pi * 3.0) * 0.65

    # (N, C=2, T=24, J=18): бугуй (4, 7) болон мөр (2, 5)-нд огцом хөдөлгөөн өгнө
    jitter = rng.uniform(0.7, 1.3, size=(n, 1)).astype(np.float32)
    X_anom[:, 0, :, IDX_R_WRIST] += burst * jitter
    X_anom[:, 1, :, IDX_R_WRIST] -= np.abs(burst) * 0.85 * jitter
    X_anom[:, 0, :, IDX_L_WRIST] -= burst * 0.75 * jitter
    X_anom[:, 0, :, IDX_R_SHOULDER] += np.cos(t * 5.0) * 0.30
    X_anom[:, 0, :, IDX_L_SHOULDER] -= np.cos(t * 5.0) * 0.30

    X_all = np.concatenate([X_normal, X_anom], axis=0)
    y_all = np.concatenate([np.zeros(n, dtype=np.int64), np.ones(n, dtype=np.int64)], axis=0)
    return X_all, y_all


def create_demo_poselift_dataset(num_samples: int = 800, seed: int = 42) -> Tuple[np.ndarray, np.ndarray]:
    """
    Хэрэглэгч бодит өгөгдөл татаагүй үед скриптийг шууд турших зориулалттай
    PoseLift бүтэцтэй `(N, 2, 24, 18)` жишээ өгөгдөл үүсгэнэ.
    """
    rng = np.random.default_rng(seed)
    X_list: List[np.ndarray] = []
    y_list: List[int] = []

    t = np.linspace(0.0, 1.0, SEQ_LEN, dtype=np.float32)[:, None]

    for i in range(num_samples):
        is_anomaly = i % 2 == 1
        # Суурь 18 үе мөчний байрлал
        base = rng.normal(0.0, 0.05, size=(SEQ_LEN, NUM_JOINTS, 2)).astype(np.float32)
        base[:, :, 0] += np.linspace(-0.3, 0.3, NUM_JOINTS, dtype=np.float32)[None, :]
        base[:, :, 1] += np.linspace(-0.6, 0.6, NUM_JOINTS, dtype=np.float32)[None, :]

        if is_anomaly:
            # Сэжигтэй хөдөлгөөн: бугуй (4, 7) огцом хөдөлж, мөр (2, 5) эргэлдэнэ
            burst = np.sin(t * np.pi * 3.0) * 0.55
            base[:, IDX_R_WRIST, 0] += burst[:, 0]
            base[:, IDX_R_WRIST, 1] -= np.abs(burst[:, 0]) * 0.8
            base[:, IDX_L_WRIST, 0] -= burst[:, 0] * 0.7
            base[:, IDX_R_SHOULDER, 0] += np.cos(t[:, 0] * 5.0) * 0.28
            base[:, IDX_L_SHOULDER, 0] -= np.cos(t[:, 0] * 5.0) * 0.28
        else:
            # Хэвийн алхалт: зөөлөн жигд хэмнэлтэй хөдөлгөөн
            walk = np.sin(t * np.pi * 1.5) * 0.10
            base[:, :, 0] += walk

        X_list.append(normalize_pose_window(base))
        y_list.append(1 if is_anomaly else 0)

    return np.stack(X_list, axis=0), np.asarray(y_list, dtype=np.int64)


# =============================================================================
# АЛХАМ 2: Logistic Regression & Random Forest-д Зориулсан Шинж Чанар Ялгах
# =============================================================================
def extract_tabular_features(X: np.ndarray) -> np.ndarray:
    """
    `(N, 2, 24, 18)` хэмжээст дарааллаас 9 ойлгомжтой хөдөлгөөний шинж чанар тооцоолно
    (research/STG-NF/run_iforest_poselift.py-ийн 90%-ийн хурд болон хурдатгалын хамт):
      0. Нийт үе мөчний дундаж хурд
      1. Хурдны хэлбэлзэл (std)
      2. Хурдны 90-р персентиль (speed_p90)
      3. Хурдатгалын дундаж (acc_mean)
      4. Хурдатгалын хэлбэлзэл (acc_std)
      5. Баруун ба зүүн бугуйн оргил хурд
      6. Мөрний өргөн/эргэлтийн өөрчлөлт
      7. Бугуй болон хүзүүний өндрийн зөрүү
      8. Их биеийн бөхийлтийн өөрчлөлт
    """
    # X -> (N, T=24, J=18, C=2)
    seq = np.transpose(X, (0, 2, 3, 1))
    vel = np.linalg.norm(np.diff(seq, axis=1), axis=-1)  # (N, 23, 18)
    acc = np.diff(vel, axis=1)  # (N, 22, 18)

    mean_speed = vel.mean(axis=(1, 2))
    std_speed = vel.std(axis=(1, 2))
    speed_p90 = np.percentile(vel, 90, axis=(1, 2))
    acc_mean = acc.mean(axis=(1, 2))
    acc_std = acc.std(axis=(1, 2))
    wrist_peak = np.maximum(vel[:, :, IDX_R_WRIST].max(axis=1), vel[:, :, IDX_L_WRIST].max(axis=1))

    shoulder_span = np.linalg.norm(seq[:, :, IDX_R_SHOULDER, :] - seq[:, :, IDX_L_SHOULDER, :], axis=-1)
    shoulder_change = shoulder_span.std(axis=1)

    neck_y = seq[:, :, IDX_NECK, 1]
    wrist_min_y = np.minimum(seq[:, :, IDX_R_WRIST, 1], seq[:, :, IDX_L_WRIST, 1])
    hand_raise = (neck_y - wrist_min_y).max(axis=1)

    hip_y = 0.5 * (seq[:, :, IDX_R_HIP, 1] + seq[:, :, IDX_L_HIP, 1])
    torso_lean_std = np.abs(neck_y - hip_y).std(axis=1)

    return np.nan_to_num(
        np.stack(
            [
                mean_speed,
                std_speed,
                speed_p90,
                acc_mean,
                acc_std,
                wrist_peak,
                shoulder_change,
                hand_raise,
                torso_lean_std,
            ],
            axis=1,
        ),
        nan=0.0,
        posinf=0.0,
        neginf=0.0,
    ).astype(np.float32)


# =============================================================================
# АЛХАМ 3: PoseLift Keypoint Ангилагч (PyTorch -> .ONNX)
# =============================================================================
class PoseLiftKeypointClassifier(nn.Module):
    """
    `(batch, 2, 24, 18)` PoseLift оролтыг шууд авч logit гаргадаг хөнгөн CNN+MLP загвар.
    `backend/ai_inference.py`-ийн `PoseLiftAdapter`-тай 100% нийцнэ.
    """

    def __init__(self) -> None:
        super().__init__()
        self.net = nn.Sequential(
            nn.Conv2d(NUM_COORDS, 16, kernel_size=(3, 3), padding=1),
            nn.ReLU(),
            nn.Conv2d(16, 32, kernel_size=(3, 3), padding=1),
            nn.ReLU(),
            nn.AdaptiveAvgPool2d((4, 3)),
            nn.Flatten(),
            nn.Linear(32 * 4 * 3, 64),
            nn.ReLU(),
            nn.Dropout(0.2),
            nn.Linear(64, 1),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x)


def evaluate_binary(name: str, y_true: np.ndarray, probs: np.ndarray) -> None:
    """Сургасан загварын чанарыг ойлгомжтой хэвлэнэ."""
    preds = (probs >= 0.5).astype(int)
    acc = accuracy_score(y_true, preds)
    f1 = f1_score(y_true, preds, zero_division=0)
    auc = roc_auc_score(y_true, probs) if len(np.unique(y_true)) > 1 else 0.0
    print(f"  [{name}] Accuracy: {acc:.3f} | F1: {f1:.3f} | ROC-AUC: {auc:.3f}")


def export_sklearn_to_onnx(model: Pipeline, n_features: int, out_path: Path) -> None:
    """Scikit-learn (Logistic Regression / Random Forest) загварыг ONNX болгоно."""
    from skl2onnx import convert_sklearn
    from skl2onnx.common.data_types import FloatTensorType

    initial_type = [("motion_features", FloatTensorType([None, n_features]))]
    onnx_model = convert_sklearn(model, initial_types=initial_type, target_opset=15)
    out_path.write_bytes(onnx_model.SerializeToString())
    print(f"  -> Хадгалагдлаа: {out_path}")


def train_and_export(X: np.ndarray, y: np.ndarray, out_dir: Path, epochs: int) -> None:
    """Бүх 3 загварыг сургаж, үнэлээд `.onnx` файл болгож шалгана."""
    out_dir.mkdir(parents=True, exist_ok=True)

    # Сургалт (80%) ба Шалгалт (20%) хуваалт
    stratify = y if len(np.unique(y)) > 1 else None
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=stratify
    )

    print(f"\nНийт цонх: {len(X)} (Сургалт: {len(X_train)}, Шалгалт: {len(X_test)})")
    print("-" * 60)

    # 1) Logistic Regression (тэнцвэргүй ангилалд class_weight="balanced" ашиглана)
    F_train = extract_tabular_features(X_train)
    F_test = extract_tabular_features(X_test)

    logreg = Pipeline([
        ("scaler", StandardScaler()),
        ("clf", LogisticRegression(max_iter=1000, class_weight="balanced")),
    ])
    logreg.fit(F_train, y_train)
    evaluate_binary("Logistic Regression", y_test, logreg.predict_proba(F_test)[:, 1])
    export_sklearn_to_onnx(logreg, F_train.shape[1], out_dir / "poselift_logreg.onnx")

    # 2) Random Forest
    rf = Pipeline(
        [
            ("scaler", StandardScaler()),
            ("clf", RandomForestClassifier(n_estimators=120, max_depth=8, class_weight="balanced", random_state=42)),
        ]
    )
    rf.fit(F_train, y_train)
    evaluate_binary("Random Forest", y_test, rf.predict_proba(F_test)[:, 1])
    export_sklearn_to_onnx(rf, F_train.shape[1], out_dir / "poselift_rf.onnx")

    # 2.5) Isolation Forest (research/STG-NF/run_iforest_poselift.py-тай ижил хэвийн өгөгдөл дээр сургана)
    normal_mask = y_train == 0
    if int(normal_mask.sum()) >= 20:
        iforest = IsolationForest(n_estimators=200, contamination="auto", random_state=42, n_jobs=-1)
        iforest.fit(F_train[normal_mask])
        if_scores = -iforest.decision_function(F_test)
        if_auc = roc_auc_score(y_test, if_scores) if len(np.unique(y_test)) > 1 else 0.0
        if_preds = (iforest.predict(F_test) == -1).astype(int)
        if_f1 = f1_score(y_test, if_preds, zero_division=0)
        print(f"  [Isolation Forest (research)] F1: {if_f1:.3f} | ROC-AUC: {if_auc:.3f}")
        try:
            from skl2onnx import convert_sklearn
            from skl2onnx.common.data_types import FloatTensorType

            if_onnx = convert_sklearn(
                iforest,
                initial_types=[("motion_features", FloatTensorType([None, F_train.shape[1]]))],
                target_opset={"": 15, "ai.onnx.ml": 3},
            )
            if_path = out_dir / "poselift_iforest.onnx"
            if_path.write_bytes(if_onnx.SerializeToString())
            print(f"  -> Хадгалагдлаа: {if_path}")
        except Exception as exc:
            print(f"  [Анхаар] Isolation Forest ONNX экспорт алгасагдлаа: {exc}")

    # 3) PoseLift Keypoint Ангилагч (PyTorch CNN -> ONNX)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = PoseLiftKeypointClassifier().to(device)
    optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)
    n_pos = max(1, int((y_train == 1).sum()))
    n_neg = max(1, int((y_train == 0).sum()))
    pos_weight = torch.tensor([n_neg / n_pos], dtype=torch.float32, device=device)
    criterion = nn.BCEWithLogitsLoss(pos_weight=pos_weight)

    train_loader = DataLoader(
        TensorDataset(torch.from_numpy(X_train), torch.from_numpy(y_train.astype(np.float32))),
        batch_size=32,
        shuffle=True,
    )

    model.train()
    for epoch in range(1, epochs + 1):
        total_loss = 0.0
        for bx, by in train_loader:
            bx, by = bx.to(device), by.to(device).unsqueeze(1)
            optimizer.zero_grad()
            loss = criterion(model(bx), by)
            loss.backward()
            optimizer.step()
            total_loss += float(loss.item())
        if epoch == 1 or epoch == epochs or epoch % 5 == 0:
            print(f"  [PoseLift CNN] Epoch {epoch}/{epochs} - Loss: {total_loss / max(1, len(train_loader)):.4f}")

    model.eval()
    with torch.no_grad():
        logits = model(torch.from_numpy(X_test).to(device)).cpu().numpy().flatten()
        probs = 1.0 / (1.0 + np.exp(-logits))
    evaluate_binary("PoseLift Keypoint CNN", y_test, probs)

    onnx_path = out_dir / "poselift_classifier.onnx"
    dummy_input = torch.randn(1, NUM_COORDS, SEQ_LEN, NUM_JOINTS, device=device)
    export_kwargs = dict(
        input_names=["keypoints"],
        output_names=["anomaly_logit"],
        dynamic_axes={"keypoints": {0: "batch"}, "anomaly_logit": {0: "batch"}},
        opset_version=15,
    )
    try:
        # PyTorch 2.6+ дээр onnxscript шаардахгүй классик экспортоор гаргана
        torch.onnx.export(model, dummy_input, str(onnx_path), dynamo=False, **export_kwargs)
    except TypeError:
        torch.onnx.export(model, dummy_input, str(onnx_path), **export_kwargs)
    print(f"  -> Хадгалагдлаа: {onnx_path}")

    # ONNX файлыг onnxruntime-аар шууд шалгах
    import onnxruntime as ort

    sess = ort.InferenceSession(str(onnx_path))
    sample = X_test[:1].astype(np.float32)
    out = sess.run(None, {"keypoints": sample})[0]
    score = float(1.0 / (1.0 + np.exp(-float(np.mean(out)))))
    print(f"\n[Шалгалт амжилттай] {onnx_path.name} жишээ таамаглал: {score:.4f}")
    print(f"Backend дээр ашиглах бол: SENTINEL_POSELIFT_MODEL_PATH={onnx_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description="TeCSAR-UNCC/PoseLift ONNX сургалтын скрипт")
    parser.add_argument("--pose-dir", type=Path, default=None, help="PoseLift keypoint JSON/PKL хавтас")
    parser.add_argument("--label-dir", type=Path, default=None, help="PoseLift .npy label хавтас")
    parser.add_argument("--out-dir", type=Path, default=Path("backend/models"), help="ONNX хадгалах хавтас")
    parser.add_argument("--epochs", type=int, default=15, help="PoseLift CNN сургах эргэлтийн тоо")
    parser.add_argument("--demo", action="store_true", help="Жишээ өгөгдөл үүсгэж турших")
    parser.add_argument(
        "--bootstrap-anomalies",
        action="store_true",
        help="Зөвхөн 1 төрлийн (хэвийн) анги олдсон үед бодит траекториос сэжигтэй жишээ нэмж сургах",
    )
    args = parser.parse_args()

    if args.demo or args.pose_dir is None:
        print("Жишээ PoseLift өгөгдөл үүсгэж байна (бодит өгөгдөл бол --pose-dir өгнө үү)...")
        X, y = create_demo_poselift_dataset()
    else:
        print(f"PoseLift өгөгдөл уншиж байна: {args.pose_dir}")
        try:
            X, y = load_real_poselift_dataset(args.pose_dir, args.label_dir)
        except (FileNotFoundError, RuntimeError) as err:
            print(f"\n[Алдаа] {err}")
            sys.exit(1)

        if len(np.unique(y)) < 2:
            if args.bootstrap_anomalies and int((y == 0).sum()) > 0:
                print("\n[Анхаар] Зөвхөн хэвийн (0) өгөгдөл олдсон тул --bootstrap-anomalies горимоор сэжигтэй жишээ үүсгэж сургаж байна...")
                X, y = add_synthetic_anomalies_from_normal(X[y == 0])
            else:
                print(
                    "\n[Алдаа] Өгөгдөл дотор зөвхөн 1 анги (0 эсвэл 1) олдсон тул ангилагч сургах боломжгүй байна.\n"
                    "  Шалгах зүйлс:\n"
                    "  1) PoseLift/pose/train нь зөвхөн хэвийн (0) бичлэг агуулдаг бөгөөд сэжигтэй (1) шошго нь\n"
                    "     PoseLift/pose/test + PoseLift/gt/test_frame_mask/*.npy дотор байдаг. Дээрх хэвлэгдсэн .npy тоо 0 биш эсэхийг шалгана уу.\n"
                    "  2) Хэрэв танд зөвхөн хэвийн өгөгдөл байгаа бөгөөд сургалтаа шууд дуусгах бол '--bootstrap-anomalies' нэмж ажиллуулна уу:\n"
                    f"     py -3.14 backend/train_poselift.py --pose-dir {args.pose_dir} --bootstrap-anomalies"
                )
                sys.exit(1)

    train_and_export(X, y, args.out_dir, args.epochs)


if __name__ == "__main__":
    main()
