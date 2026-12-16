from pathlib import Path
import json
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]

DATA = ROOT / "dataset" / "Json_files" / "data" / "PoseLift"
RESULTS = ROOT / "results"

RESULTS.mkdir(exist_ok=True)

records = []

print("=" * 65)
print("POSELIFT PREPROCESSING VALIDATION")
print("=" * 65)

for split in ["train", "test"]:

    files = sorted(
        (DATA / "pose" / split).glob("*.json")
    )

    for path in files:

        with open(path, encoding="utf-8") as f:
            data = json.load(f)

        for person_id, frames in data.items():

            if not frames:
                continue

            string_order = sorted(frames.keys())

            numeric_order = sorted(
                frames.keys(),
                key=int
            )

            frame_ids = np.array(
                [int(k) for k in numeric_order]
            )

            differences = np.diff(frame_ids)

            missing_frames = int(
                np.maximum(differences - 1, 0).sum()
            )

            points = np.array([
                frames[k]["keypoints"]
                for k in numeric_order
            ], dtype=float).reshape(-1, 17, 3)

            xy = points[:, :, :2]

            x_std = float(np.std(xy[:, :, 0]))
            y_std = float(np.std(xy[:, :, 1]))

            records.append({
                "split": split,
                "video_id": path.stem,
                "person_id": person_id,
                "track_length": len(frame_ids),
                "sorting_mismatch":
                    string_order != numeric_order,
                "has_frame_gaps":
                    bool((differences > 1).any()),
                "missing_internal_frames":
                    missing_frames,
                "x_std": x_std,
                "y_std": y_std,
                "zero_x_std": x_std == 0,
                "zero_y_std": y_std == 0,
                "nonfinite_xy":
                    int((~np.isfinite(xy)).sum()),
                "shorter_than_24":
                    len(frame_ids) < 24
            })

df = pd.DataFrame(records)

for split in ["train", "test"]:

    part = df[df["split"] == split]

    print("\n" + "=" * 65)
    print(split.upper())
    print("=" * 65)

    print("Total person tracks:", len(part))

    print(
        "Sorting mismatches:",
        part["sorting_mismatch"].sum()
    )

    print(
        "Tracks with frame gaps:",
        part["has_frame_gaps"].sum()
    )

    print(
        "Missing internal frames:",
        part["missing_internal_frames"].sum()
    )

    print(
        "Zero X standard deviation:",
        part["zero_x_std"].sum()
    )

    print(
        "Zero Y standard deviation:",
        part["zero_y_std"].sum()
    )

    print(
        "Nonfinite XY coordinates:",
        part["nonfinite_xy"].sum()
    )

    print(
        "Tracks shorter than 24 frames:",
        part["shorter_than_24"].sum()
    )

    print("\nTRACK LENGTH STATISTICS")

    print(
        part["track_length"].describe()
    )

summary_columns = [
    "sorting_mismatch",
    "has_frame_gaps",
    "missing_internal_frames",
    "zero_x_std",
    "zero_y_std",
    "nonfinite_xy",
    "shorter_than_24"
]

summary = df.groupby("split")[summary_columns].sum()

summary["total_tracks"] = (
    df.groupby("split").size()
)

print("\n" + "=" * 65)
print("FINAL PREPROCESSING AUDIT")
print("=" * 65)

print(summary.to_string())

df.to_csv(
    RESULTS / "preprocessing_track_details.csv",
    index=False
)

summary.to_csv(
    RESULTS / "preprocessing_validation_summary.csv"
)

print("\nResults saved successfully!")