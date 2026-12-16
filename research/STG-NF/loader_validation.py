from pathlib import Path
import json
import numpy as np

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data" / "PoseLift"

print("=" * 60)
print("PROCESSED DATA VALIDATION")
print("=" * 60)

for split in ["train", "test"]:

    files = sorted(
        (DATA / "pose" / split).glob("*.json")
    )

    total_records = 0
    invalid_shapes = 0
    nonfinite_values = 0

    for path in files:

        with open(path, encoding="utf-8") as f:
            data = json.load(f)

        for frames in data.values():
            for record in frames.values():

                points = np.asarray(
                    record["keypoints"],
                    dtype=np.float64
                )

                total_records += 1

                if points.shape != (51,):
                    invalid_shapes += 1
                    continue

                nonfinite_values += int(
                    (~np.isfinite(points)).sum()
                )

    print("\nSplit:", split)
    print("Files:", len(files))
    print("Records:", total_records)
    print("Invalid shapes:", invalid_shapes)
    print("Nonfinite values:", nonfinite_values)

    assert invalid_shapes == 0
    assert nonfinite_values == 0

print("\nProcessed data structure: PASS")