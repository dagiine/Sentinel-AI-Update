from pathlib import Path
import json
import shutil
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]

RAW = ROOT / "dataset" / "Json_files" / "data" / "PoseLift"
OUTPUT = ROOT / "dataset_processed" / "PoseLift"
RESULTS = ROOT / "results"

summary = []

print("=" * 65)
print("POSELIFT DATA CLEANING")
print("=" * 65)

for split in ["train", "test"]:

    source = RAW / "pose" / split
    destination = OUTPUT / "pose" / split

    destination.mkdir(parents=True, exist_ok=True)

    files = sorted(source.glob("*.json"))

    total_records = 0
    nan_fixed = 0
    invalid_fixed = 0
    sorting_mismatches = 0

    for path in files:

        with open(path, encoding="utf-8") as f:
            data = json.load(f)

        cleaned_data = {}

        for person_id, frames in data.items():

            cleaned_frames = {}

            numeric_order = sorted(frames.keys(), key=int)

            if sorted(frames.keys()) != numeric_order:
                sorting_mismatches += 1

            for frame_id in numeric_order:

                record = frames[frame_id].copy()

                points = np.asarray(
                    record["keypoints"],
                    dtype=float
                ).reshape(17, 3).copy()

                if not np.isfinite(points[:, :2]).all():
                    raise ValueError(
                        f"Invalid XY coordinates: {path.name}"
                    )

                confidence = points[:, 2]

                missing = ~np.isfinite(confidence)

                nan_fixed += int(missing.sum())

                confidence[missing] = 0.0

                invalid = (
                    (confidence < 0) |
                    (confidence > 1)
                )

                invalid_fixed += int(invalid.sum())

                points[:, 2] = np.clip(confidence, 0, 1)

                record["keypoints"] = points.flatten().tolist()

                cleaned_frames[frame_id] = record

                total_records += 1

            cleaned_data[person_id] = cleaned_frames

        output_path = destination / path.name

        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(
                cleaned_data,
                f,
                ensure_ascii=False,
                allow_nan=False
            )

    metrics = {
        "split": split,
        "json_files": len(files),
        "person_frame_records": total_records,
        "nan_confidence_fixed": nan_fixed,
        "invalid_confidence_fixed": invalid_fixed,
        "sorting_mismatches": sorting_mismatches
    }

    summary.append(metrics)

    print("\n" + "=" * 65)
    print(split.upper())
    print("=" * 65)

    for key, value in metrics.items():
        print(f"{key}: {value}")


# Copy original labels without modification

label_source = RAW / "gt" / "test_frame_mask"
label_destination = OUTPUT / "gt" / "test_frame_mask"

label_destination.mkdir(parents=True, exist_ok=True)

label_files = list(label_source.glob("*.npy"))

for path in label_files:
    shutil.copy2(path, label_destination / path.name)

df = pd.DataFrame(summary)

df.to_csv(
    RESULTS / "data_cleaning_summary.csv",
    index=False
)

print("\n" + "=" * 65)
print("FINAL CLEANING SUMMARY")
print("=" * 65)

print(df.to_string(index=False))

print("\nCopied NPY labels:", len(label_files))
print("Processed dataset:", OUTPUT)
print("Data cleaning completed successfully!")