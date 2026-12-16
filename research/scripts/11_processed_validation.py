from pathlib import Path
import json
import hashlib
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]

RAW = ROOT / "dataset" / "Json_files" / "data" / "PoseLift"
CLEAN = ROOT / "dataset_processed" / "PoseLift"
RESULTS = ROOT / "results"

summary = []

print("=" * 65)
print("POSELIFT PROCESSED DATASET VALIDATION")
print("=" * 65)

for split in ["train", "test"]:

    raw_dir = RAW / "pose" / split
    clean_dir = CLEAN / "pose" / split

    raw_files = {p.name for p in raw_dir.glob("*.json")}
    clean_files = {p.name for p in clean_dir.glob("*.json")}

    metrics = {
        "split": split,
        "json_files": len(clean_files),
        "missing_files": len(raw_files - clean_files),
        "extra_files": len(clean_files - raw_files),
        "person_frame_records": 0,
        "changed_xy_records": 0,
        "nonfinite_xy": 0,
        "nonfinite_confidence": 0,
        "invalid_confidence": 0,
        "incorrect_confidence": 0,
        "sorting_errors": 0,
        "track_id_mismatches": 0,
        "frame_id_mismatches": 0,
        "remaining_frame_gaps": 0
    }

    for filename in sorted(raw_files & clean_files):

        raw = json.loads(
            (raw_dir / filename).read_text(encoding="utf-8")
        )

        clean = json.loads(
            (clean_dir / filename).read_text(encoding="utf-8")
        )

        if set(raw) != set(clean):
            metrics["track_id_mismatches"] += 1

        for pid, frames in clean.items():

            keys = list(frames.keys())

            if keys != sorted(keys, key=int):
                metrics["sorting_errors"] += 1

            ids = sorted(int(k) for k in keys)

            metrics["remaining_frame_gaps"] += int(
                np.maximum(np.diff(ids) - 1, 0).sum()
            )

            if pid not in raw:
                continue

            if set(raw[pid]) != set(frames):
                metrics["frame_id_mismatches"] += 1

            for fid, record in frames.items():

                metrics["person_frame_records"] += 1

                points = np.asarray(
                    record["keypoints"], dtype=float
                ).reshape(17, 3)

                xy = points[:, :2]
                conf = points[:, 2]

                metrics["nonfinite_xy"] += int(
                    (~np.isfinite(xy)).sum()
                )

                metrics["nonfinite_confidence"] += int(
                    (~np.isfinite(conf)).sum()
                )

                metrics["invalid_confidence"] += int(
                    ((conf < 0) | (conf > 1)).sum()
                )

                if fid not in raw[pid]:
                    continue

                original = np.asarray(
                    raw[pid][fid]["keypoints"],
                    dtype=float
                ).reshape(17, 3)

                if not np.array_equal(
                    original[:, :2], xy
                ):
                    metrics["changed_xy_records"] += 1

                expected_conf = original[:, 2].copy()
                expected_conf[~np.isfinite(expected_conf)] = 0
                expected_conf = np.clip(expected_conf, 0, 1)

                metrics["incorrect_confidence"] += int(
                    (conf != expected_conf).sum()
                )

    summary.append(metrics)

    print("\n" + "=" * 65)
    print(split.upper())
    print("=" * 65)

    for key, value in metrics.items():
        print(f"{key}: {value}")


# Label integrity validation

raw_labels = RAW / "gt" / "test_frame_mask"
clean_labels = CLEAN / "gt" / "test_frame_mask"

raw_names = {p.name for p in raw_labels.glob("*.npy")}
clean_names = {p.name for p in clean_labels.glob("*.npy")}

matched = 0
changed = 0

for filename in raw_names & clean_names:

    raw_hash = hashlib.sha256(
        (raw_labels / filename).read_bytes()
    ).hexdigest()

    clean_hash = hashlib.sha256(
        (clean_labels / filename).read_bytes()
    ).hexdigest()

    if raw_hash == clean_hash:
        matched += 1
    else:
        changed += 1

print("\nLABEL INTEGRITY")
print("Identical NPY files:", matched)
print("Changed NPY files:", changed)
print("Missing labels:", len(raw_names - clean_names))
print("Extra labels:", len(clean_names - raw_names))

df = pd.DataFrame(summary)

df.to_csv(
    RESULTS / "processed_validation_summary.csv",
    index=False
)

print("\nFINAL VALIDATION SUMMARY")
print(df.to_string(index=False))

print("\nValidation completed!")