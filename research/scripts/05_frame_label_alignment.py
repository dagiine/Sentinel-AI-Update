from pathlib import Path
import json
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]

DATA = ROOT / "dataset" / "Json_files" / "data" / "PoseLift"
RESULTS = ROOT / "results"

test_files = sorted(
    (DATA / "pose" / "test").glob("*.json")
)

LABELS = DATA / "gt" / "test_frame_mask"

records = []

print("=" * 60)
print("POSELIFT FRAME AND LABEL AUDIT")
print("=" * 60)

for path in test_files:

    video_id = path.stem.replace(
        "_alphapose_tracked_person", ""
    )

    label_path = LABELS / f"{video_id}.npy"

    if not label_path.exists():
        print("Missing label:", video_id)
        continue

    with open(path, encoding="utf-8") as f:
        data = json.load(f)

    labels = np.load(
        label_path,
        allow_pickle=False
    )

    frame_ids = set()
    person_frame_records = 0
    invalid_frame_ids = 0

    for frames in data.values():

        for frame_id in frames:

            person_frame_records += 1

            try:
                frame_ids.add(int(frame_id))
            except (ValueError, TypeError):
                invalid_frame_ids += 1

    n_labels = len(labels)

    # Check both possible indexing conventions
    zero_based_invalid = sum(
        not (0 <= i < n_labels)
        for i in frame_ids
    )

    one_based_invalid = sum(
        not (1 <= i <= n_labels)
        for i in frame_ids
    )

    records.append({
        "video_id": video_id,
        "label_frames": n_labels,
        "person_frame_records": person_frame_records,
        "unique_pose_frames": len(frame_ids),
        "min_frame_id": min(frame_ids) if frame_ids else None,
        "max_frame_id": max(frame_ids) if frame_ids else None,
        "invalid_frame_ids": invalid_frame_ids,
        "zero_based_out_of_range": zero_based_invalid,
        "one_based_out_of_range": one_based_invalid
    })

df = pd.DataFrame(records)

print("\nDATAFRAME SHAPE")
print(df.shape)

print("\nFRAME AND LABEL SUMMARY")
print(df.to_string(index=False))

print("\nTOTAL STATISTICS")

columns = [
    "label_frames",
    "person_frame_records",
    "unique_pose_frames",
    "invalid_frame_ids",
    "zero_based_out_of_range",
    "one_based_out_of_range"
]

print(df[columns].sum().to_string())

print("\nFILES WITH INDEX 0:")
print((df["min_frame_id"] == 0).sum())

print("\nFILES WITH ZERO-BASED RANGE ISSUES:")
print((df["zero_based_out_of_range"] > 0).sum())

print("\nFILES WITH ONE-BASED RANGE ISSUES:")
print((df["one_based_out_of_range"] > 0).sum())

RESULTS.mkdir(exist_ok=True)

df.to_csv(
    RESULTS / "frame_label_alignment.csv",
    index=False
)

print("\nResults saved successfully!")