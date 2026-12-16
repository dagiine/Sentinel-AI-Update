from pathlib import Path
import json
import numpy as np
import csv

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "dataset" / "Json_files" / "data" / "PoseLift"
RESULTS = ROOT / "results"

RESULTS.mkdir(exist_ok=True)

summary = []

print("=" * 60)
print("POSELIFT KEYPOINT QUALITY ANALYSIS")
print("=" * 60)

for split in ["train", "test"]:

    files = sorted((DATA / "pose" / split).glob("*.json"))

    total_records = 0
    invalid_records = 0
    missing_keypoints = 0
    null_values = 0
    nan_values = 0
    inf_values = 0
    scores_none = 0

    all_points = []

    for path in files:

        with open(path, encoding="utf-8") as f:
            data = json.load(f)

        for person_data in data.values():

            for frame_data in person_data.values():

                total_records += 1

                if frame_data.get("scores") is None:
                    scores_none += 1

                points = frame_data.get("keypoints")

                if points is None:
                    missing_keypoints += 1
                    continue

                if not isinstance(points, list) or len(points) != 51:
                    invalid_records += 1
                    continue

                null_values += sum(v is None for v in points)

                try:
                    arr = np.array(points, dtype=float).reshape(17, 3)
                except (ValueError, TypeError):
                    invalid_records += 1
                    continue

                nan_values += int(np.isnan(arr).sum())
                inf_values += int(np.isinf(arr).sum())

                all_points.append(arr)

    points = np.concatenate(all_points, axis=0)

    x = points[:, 0]
    y = points[:, 1]
    confidence = points[:, 2]

    valid_conf = confidence[np.isfinite(confidence)]
    valid_x = x[np.isfinite(x)]
    valid_y = y[np.isfinite(y)]

    print("\n" + "=" * 60)
    print(split.upper())
    print("=" * 60)

    metrics = {
        "JSON files": len(files),
        "Person-frame records": total_records,
        "Parsed keypoints": len(points),
        "Invalid records": invalid_records,
        "Missing keypoints": missing_keypoints,
        "Null values": null_values,
        "NaN values": nan_values,
        "Infinity values": inf_values,
        "Scores None": scores_none,
        "Invalid confidence": int(
            ((valid_conf < 0) | (valid_conf > 1)).sum()
        ),
        "X min": valid_x.min(),
        "X max": valid_x.max(),
        "Y min": valid_y.min(),
        "Y max": valid_y.max(),
        "Mean confidence": valid_conf.mean(),
        "Median confidence": np.median(valid_conf),
        "Confidence below 0.1 (%)": round(
            (valid_conf < 0.1).mean() * 100, 2
        ),
        "Confidence below 0.3 (%)": round(
            (valid_conf < 0.3).mean() * 100, 2
        ),
        "Confidence below 0.5 (%)": round(
            (valid_conf < 0.5).mean() * 100, 2
        )
    }

    for metric, value in metrics.items():
        print(f"{metric}: {value}")
        summary.append([split, metric, value])

output = RESULTS / "keypoint_quality_summary.csv"

with open(output, "w", newline="", encoding="utf-8") as f:
    writer = csv.writer(f)
    writer.writerow(["split", "metric", "value"])
    writer.writerows(summary)

print("\nResults saved successfully!")
print(output)