from pathlib import Path
import json
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]

DATA = ROOT / "dataset" / "Json_files" / "data" / "PoseLift"
RESULTS = ROOT / "results"

RESULTS.mkdir(exist_ok=True)

records = []
invalid_confidence = []

print("=" * 60)
print("POSELIFT MISSING VALUES ANALYSIS")
print("=" * 60)

for split in ["train", "test"]:

    files = sorted(
        (DATA / "pose" / split).glob("*.json")
    )

    for path in files:

        with open(path, encoding="utf-8") as f:
            data = json.load(f)

        for person_id, frames in data.items():

            for frame_id, frame_data in frames.items():

                arr = np.asarray(
                    frame_data["keypoints"],
                    dtype=float
                ).reshape(17, 3)

                nan_mask = np.isnan(arr)

                invalid = (
                    np.isfinite(arr[:, 2]) &
                    (
                        (arr[:, 2] < 0) |
                        (arr[:, 2] > 1)
                    )
                )

                records.append({
                    "split": split,
                    "video_id": path.stem,
                    "nan_x": int(nan_mask[:, 0].sum()),
                    "nan_y": int(nan_mask[:, 1].sum()),
                    "nan_confidence": int(nan_mask[:, 2].sum()),
                    "nan_total": int(nan_mask.sum()),
                    "affected_record": bool(nan_mask.any()),
                    "all_nan": bool(nan_mask.all()),
                    "invalid_confidence": int(invalid.sum())
                })

                for value in arr[invalid, 2]:

                    invalid_confidence.append({
                        "split": split,
                        "video_id": path.stem,
                        "confidence": float(value)
                    })

df = pd.DataFrame(records)

print("\nDATAFRAME SHAPE")
print(df.shape)

columns = [
    "nan_x",
    "nan_y",
    "nan_confidence",
    "nan_total",
    "affected_record",
    "all_nan",
    "invalid_confidence"
]

print("\nMISSING VALUES BY SPLIT")

summary = df.groupby("split")[columns].sum()

print(summary.to_string())

print("\nTOTAL NaN VALUES")
print(df["nan_total"].sum())

print("\nAFFECTED PERSON-FRAME RECORDS")
print(df["affected_record"].sum())

print("\nCOMPLETELY EMPTY PERSON-FRAME RECORDS")
print(df["all_nan"].sum())

print("\nAFFECTED RECORD PERCENTAGE")

print(
    round(
        df["affected_record"].mean() * 100,
        2
    )
)

print("\nINVALID CONFIDENCE VALUES")

invalid_df = pd.DataFrame(
    invalid_confidence,
    columns=["split", "video_id", "confidence"]
)

print(invalid_df.to_string(index=False))

print("\nFILES CONTAINING NaN VALUES")

file_summary = (
    df.groupby(["split", "video_id"])[columns]
    .sum()
    .reset_index()
)

affected_files = file_summary[
    file_summary["nan_total"] > 0
]

print("Affected files:", len(affected_files))

print(
    affected_files
    .sort_values("nan_total", ascending=False)
    .head(10)
    .to_string(index=False)
)

summary.to_csv(
    RESULTS / "missing_values_summary.csv"
)

file_summary.to_csv(
    RESULTS / "missing_values_by_file.csv",
    index=False
)

invalid_df.to_csv(
    RESULTS / "invalid_confidence_values.csv",
    index=False
)

print("\nResults saved successfully!")