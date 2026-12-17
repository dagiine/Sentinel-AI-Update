"""
SENTINEL AI — TeCSAR-UNCC/PoseLift Бодит Өгөгдөл Дээр Загвар Сургах ба .ONNX Экспортлох Скрипт
===============================================================================================

Энэ скрипт нь ЗӨВХӨН бодит TeCSAR-UNCC/PoseLift өгөгдлийн сан дээр загвар сургана
(зохиомол/демо өгөгдөл ашиглахгүй):
  1. `PoseLift/pose/train` (хэвийн 0) болон `PoseLift/pose/test` + `PoseLift/gt/test_frame_mask/*.npy`
     (хэвийн 0 ба хулгай/хэвийн бус 1)-аас AlphaPose 17/18 цэгийн траектори уншина.
  2. 24 кадр бүхий гулсах цонх (sliding window -> shape: (2, 24, 18)) үүсгэнэ.
  3. Клипийн ID-аар (`GroupShuffleSplit`) сургалт ба шалгалтын багцад салгаж дата алдагдлаас (leakage) сэргийлнэ.
  4. Logistic Regression, Random Forest, Isolation Forest болон PyTorch CNN загваруудыг сургаж `.onnx` болгоно.

Ажиллуулах:
  pip install -r backend/requirements-train.txt
  python3 backend/train_poselift.py --pose-dir PoseLift/pose --label-dir PoseLift/gt/test_frame_mask

Гарах файлууд (`backend/models/`):
  - poselift_logreg.onnx
  - poselift_rf.onnx
  - poselift_iforest.onnx
  - poselift_classifier.onnx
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
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, roc_auc_score
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset

# PoseLift бүтцийн тогтмолууд (`backend/ai_inference.py`-тай ижил)
SEQ_LEN = 24       # Нэг цонхонд авах кадрын тоо
NUM_JOINTS = 18    # COCO / OpenPose биеийн 18 цэг
NUM_COORDS = 2     # (X, Y) координат

# 18 цэгийн гол индексүүд (OpenPose / PoseLift COCO бүтэц)
IDX_NECK = 1
IDX_R_SHOULDER = 2
IDX_L_SHOULDER = 5
IDX_R_WRIST = 4
IDX_L_WRIST = 7
IDX_R_HIP = 8
IDX_L_HIP = 11


def load_pose_file(path: Path) -> Any:
    """JSON эсвэл Pickle (.pkl) хэлбэрийн PoseLift файлыг уншина."""
    if path.suffix.lower() == ".json":
        with path.open("r", encoding="utf-8") as f:
            return json.load(f)
    with path.open("rb") as f:
        return pickle.load(f)


def _parse_frame_index(frame_key: Any) -> int | None:
    """Кадрын нэрээс тоон индексийг нь ялгаж авна."""
    m = re.search(r"\d+", str(frame_key))
    return int(m.group(0)) if m else None


def _extract_xy_18(kp_raw: Any) -> np.ndarray | None:
    """18 эсвэл 17 цэгтэй XYC/XY жагсаалтыг NaN-гүй (18, 2) хэлбэрт хөрвүүлнэ."""
    arr = np.nan_to_num(np.asarray(kp_raw, dtype=np.float32).flatten(), nan=0.0, posinf=0.0, neginf=0.0)
    if arr.size >= NUM_JOINTS * 3:
        return arr[: NUM_JOINTS * 3].reshape(NUM_JOINTS, 3)[:, :2]
    if arr.size >= NUM_JOINTS * 2:
        return arr[: NUM_JOINTS * 2].reshape(NUM_JOINTS, 2)
    # AlphaPose 17-point (COCO-17) файл байвал хүзүүний 18 дахь цэгийг (Neck = мөрнүүдийн дундаж) нэмнэ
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
    """PoseLift файлыг { person_id: { frame_idx: np.ndarray(shape=(18, 2)) } } болгоно."""
    tracks: Dict[str, Dict[int, np.ndarray]] = {}
    if not isinstance(raw_data, dict):
        return tracks

    for outer_key, outer_val in raw_data.items():
        if not isinstance(outer_val, dict):
            continue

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
    """Координатыг хүн болон камерын байрлалаас үл хамааран нормчилно: (24, 18, 2) -> (2, 24, 18)."""
    w = np.nan_to_num(window_txj2.astype(np.float32).copy(), nan=0.0, posinf=0.0, neginf=0.0)
    valid = (np.abs(w[..., 0]) + np.abs(w[..., 1])) > 1e-5
    if np.any(valid):
        mean_x = float(w[..., 0][valid].mean())
        mean_y = float(w[..., 1][valid].mean())
        std_xy = float(max(1e-3, np.std(w[valid])))
        w[..., 0] = np.where(valid, (w[..., 0] - mean_x) / std_xy, 0.0)
        w[..., 1] = np.where(valid, (w[..., 1] - mean_y) / std_xy, 0.0)

    return np.transpose(w, (2, 0, 1))


def _strip_pose_suffix(stem: str) -> str:
    return re.sub(
        r"(_alphapose_tracked_person|_tracked_person|_keypoints|_pose)$",
        "",
        stem,
        flags=re.IGNORECASE,
    )


def _find_label_file(pf: Path, npy_files: List[Path]) -> Path | None:
    """Pose JSON файлын нэрийг gt/test_frame_mask доторх .npy файлтай тааруулна."""
    if not npy_files:
        return None

    clean_stem = _strip_pose_suffix(pf.stem).lower()
    raw_stem = pf.stem.lower()

    for nf in npy_files:
        nstem = nf.stem.lower()
        if nstem in (raw_stem, clean_stem):
            return nf

    for nf in npy_files:
        nclean = re.sub(r"(_frame_mask|_mask|_gt|_label)$", "", nf.stem.lower())
        if nclean == clean_stem or clean_stem in nclean or nclean in clean_stem:
            return nf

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
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """
    TeCSAR-UNCC/PoseLift хавтаснаас ЗӨВХӨН бодит 24 кадртай цонхууд, 0/1 шошго,
    клип ID болон train/test эх үүсвэрийн заагч (`is_train_split`) бэлтгэнэ.
    """
    if not pose_dir.exists():
        raise FileNotFoundError(
            f"'{pose_dir}' бодит PoseLift хавтас олдсонгүй.\n"
            "PoseLift датасетийг татаж `PoseLift/pose` болон `PoseLift/gt/test_frame_mask` хавтсанд байрлуулна уу:\n"
            "  git clone https://github.com/TeCSAR-UNCC/PoseLift.git PoseLift"
        )

    pose_files = sorted(list(pose_dir.rglob("*.json")) + list(pose_dir.rglob("*.pkl")))
    if not pose_files:
        raise FileNotFoundError(
            f"'{pose_dir}' дотор PoseLift .json эсвэл .pkl өгөгдлийн файл олдсонгүй."
        )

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

    if not npy_files:
        raise FileNotFoundError(
            "PoseLift .npy ground-truth шошгын файл олдсонгүй (`PoseLift/gt/test_frame_mask/*.npy`)."
        )

    print(f"  PoseLift pose файл: {len(pose_files)} | .npy шошго: {len(npy_files)}")

    windows: List[np.ndarray] = []
    labels: List[int] = []
    groups: List[str] = []
    from_train_dir: List[bool] = []
    matched_npy_count = 0

    for pf in pose_files:
        tracks = parse_person_tracks(load_pose_file(pf))
        if not tracks:
            continue

        clip_id = _strip_pose_suffix(pf.stem)
        is_train_folder = "train" in [part.lower() for part in pf.parts]

        frame_labels: np.ndarray | None = None
        if not is_train_folder:
            matched_npy = _find_label_file(pf, npy_files)
            if matched_npy is not None and matched_npy.exists():
                frame_labels = np.load(matched_npy).astype(int).flatten()
                matched_npy_count += 1

        # PoseLift/pose/train нь зөвхөн хэвийн (0) бичлэгүүд агуулдаг; харин .npy шошготой бичлэг бүрээс
        # frame-level ground truth-г шууд авна.
        if not is_train_folder and frame_labels is None:
            continue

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
                    y = 1 if (valid_idx and (frame_labels[valid_idx] > 0).mean() >= 0.15) else 0
                else:
                    y = 0

                labels.append(y)
                groups.append(clip_id)
                from_train_dir.append(is_train_folder)

    if not windows:
        raise RuntimeError("Бодит PoseLift өгөгдлөөс 24+ кадртай хүний траектори олдсонгүй.")

    y_arr = np.asarray(labels, dtype=np.int64)
    print(f"  .npy шошготой таарсан test файл: {matched_npy_count}")
    print(f"  Нийт бодит PoseLift цонх -> Хэвийн (0): {int((y_arr == 0).sum())} | Сэжигтэй (1): {int((y_arr == 1).sum())}")
    return (
        np.stack(windows, axis=0),
        y_arr,
        np.asarray(groups),
        np.asarray(from_train_dir, dtype=bool),
    )


def extract_tabular_features(X: np.ndarray) -> np.ndarray:
    """`(N, 2, 24, 18)` PoseLift дарааллаас 9 хөдөлгөөний шинж чанар тооцоолно."""
    seq = np.transpose(X, (0, 2, 3, 1))
    vel = np.linalg.norm(np.diff(seq, axis=1), axis=-1)
    acc = np.diff(vel, axis=1)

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


class PoseLiftKeypointClassifier(nn.Module):
    """`(batch, 2, 24, 18)` PoseLift оролтыг авч logit гаргадаг CNN+MLP загвар."""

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
    preds = (probs >= 0.5).astype(int)
    acc = accuracy_score(y_true, preds)
    f1 = f1_score(y_true, preds, zero_division=0)
    auc = roc_auc_score(y_true, probs) if len(np.unique(y_true)) > 1 else 0.0
    print(f"  [{name}] Accuracy: {acc:.3f} | F1: {f1:.3f} | ROC-AUC: {auc:.3f}")


def export_sklearn_to_onnx(model: Pipeline, n_features: int, out_path: Path) -> None:
    from skl2onnx import convert_sklearn
    from skl2onnx.common.data_types import FloatTensorType

    initial_type = [("motion_features", FloatTensorType([None, n_features]))]
    onnx_model = convert_sklearn(model, initial_types=initial_type, target_opset=15)
    out_path.write_bytes(onnx_model.SerializeToString())
    print(f"  -> Хадгалагдлаа: {out_path}")


def train_and_export(
    X: np.ndarray,
    y: np.ndarray,
    groups: np.ndarray,
    from_train_dir: np.ndarray,
    out_dir: Path,
    epochs: int,
) -> None:
    """Бүх загварыг ЗӨВХӨН бодит PoseLift клипүүдээр сургаж `.onnx` болгоно."""
    out_dir.mkdir(parents=True, exist_ok=True)

    # Клипийн түвшинд хуваах (нэг бичлэгийн кадрууд train болон test рүү давхар орохоос сэргийлнэ)
    splitter = GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=42)
    train_idx, test_idx = next(splitter.split(X, y, groups=groups))

    # Хэрэв санамсаргүй хуваалтаар аль нэг талд 1 анги үлдвэл олонлог дахин оролдоно
    if len(np.unique(y[test_idx])) < 2 or len(np.unique(y[train_idx])) < 2:
        for seed in range(1, 30):
            s = GroupShuffleSplit(n_splits=1, test_size=0.25, random_state=seed)
            tr, te = next(s.split(X, y, groups=groups))
            if len(np.unique(y[te])) > 1 and len(np.unique(y[tr])) > 1:
                train_idx, test_idx = tr, te
                break

    X_train, y_train = X[train_idx], y[train_idx]
    X_test, y_test = X[test_idx], y[test_idx]

    print(f"\nБодит PoseLift цонх: {len(X)} (Сургалт: {len(X_train)}, Шалгалт: {len(X_test)})")
    print("-" * 60)

    F_train = extract_tabular_features(X_train)
    F_test = extract_tabular_features(X_test)

    # 1) Logistic Regression
    logreg = Pipeline([
        ("scaler", StandardScaler()),
        ("clf", LogisticRegression(max_iter=1000, class_weight="balanced")),
    ])
    logreg.fit(F_train, y_train)
    evaluate_binary("Logistic Regression (PoseLift)", y_test, logreg.predict_proba(F_test)[:, 1])
    export_sklearn_to_onnx(logreg, F_train.shape[1], out_dir / "poselift_logreg.onnx")

    # 2) Random Forest
    rf = Pipeline([
        ("scaler", StandardScaler()),
        ("clf", RandomForestClassifier(n_estimators=120, max_depth=8, class_weight="balanced", random_state=42)),
    ])
    rf.fit(F_train, y_train)
    evaluate_binary("Random Forest (PoseLift)", y_test, rf.predict_proba(F_test)[:, 1])
    export_sklearn_to_onnx(rf, F_train.shape[1], out_dir / "poselift_rf.onnx")

    # 3) Isolation Forest — Зөвхөн PoseLift/pose/train хэвийн хөдөлгөөн дээр сургана
    train_normal_mask = (from_train_dir[train_idx]) | (y_train == 0)
    if int(train_normal_mask.sum()) >= 20:
        iforest = IsolationForest(n_estimators=200, contamination="auto", random_state=42, n_jobs=-1)
        iforest.fit(F_train[train_normal_mask])
        if_scores = -iforest.decision_function(F_test)
        if_auc = roc_auc_score(y_test, if_scores) if len(np.unique(y_test)) > 1 else 0.0
        if_preds = (iforest.predict(F_test) == -1).astype(int)
        if_f1 = f1_score(y_test, if_preds, zero_division=0)
        print(f"  [Isolation Forest (PoseLift)] F1: {if_f1:.3f} | ROC-AUC: {if_auc:.3f}")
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

    # 4) PoseLift Keypoint CNN (PyTorch -> ONNX)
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
        torch.onnx.export(model, dummy_input, str(onnx_path), dynamo=False, **export_kwargs)
    except TypeError:
        torch.onnx.export(model, dummy_input, str(onnx_path), **export_kwargs)
    print(f"  -> Хадгалагдлаа: {onnx_path}")

    import onnxruntime as ort

    sess = ort.InferenceSession(str(onnx_path))
    sample = X_test[:1].astype(np.float32)
    out = sess.run(None, {"keypoints": sample})[0]
    score = float(1.0 / (1.0 + np.exp(-float(np.mean(out)))))
    print(f"\n[Шалгалт амжилттай] {onnx_path.name} жишээ таамаглал: {score:.4f}")
    print(f"Backend дээр ашиглах бол: SENTINEL_POSELIFT_MODEL_PATH={onnx_path}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="TeCSAR-UNCC/PoseLift бодит өгөгдлийн ONNX сургалтын скрипт (зөвхөн PoseLift)"
    )
    parser.add_argument(
        "--pose-dir",
        type=Path,
        default=Path("PoseLift/pose"),
        help="PoseLift keypoint JSON/PKL хавтас (үндсэн: PoseLift/pose)",
    )
    parser.add_argument(
        "--label-dir",
        type=Path,
        default=Path("PoseLift/gt/test_frame_mask"),
        help="PoseLift .npy label хавтас (үндсэн: PoseLift/gt/test_frame_mask)",
    )
    parser.add_argument("--out-dir", type=Path, default=Path("backend/models"), help="ONNX хадгалах хавтас")
    parser.add_argument("--epochs", type=int, default=15, help="PoseLift CNN сургах эргэлтийн тоо")
    args = parser.parse_args()

    print(f"Бодит PoseLift өгөгдөл уншиж байна: {args.pose_dir}")
    try:
        X, y, groups, from_train_dir = load_real_poselift_dataset(args.pose_dir, args.label_dir)
    except (FileNotFoundError, RuntimeError) as err:
        print(f"\n[Алдаа] {err}")
        sys.exit(1)

    if len(np.unique(y)) < 2:
        print(
            "\n[Алдаа] PoseLift өгөгдөл дотор хэвийн (0) болон сэжигтэй (1) хоёр анги хоёулаа олдсонгүй.\n"
            "  `PoseLift/pose/test` болон `PoseLift/gt/test_frame_mask/*.npy` файлууд бүрэн эсэхийг шалгана уу."
        )
        sys.exit(1)

    train_and_export(X, y, groups, from_train_dir, args.out_dir, args.epochs)


if __name__ == "__main__":
    main()
