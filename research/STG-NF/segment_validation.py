from pathlib import Path
import json
import numpy as np
from utils.data_utils import normalize_pose

DATA = Path(__file__).resolve().parent / "data" / "PoseLift"

SEG_LEN = 24
STRIDE = 6

print("=" * 60)
print("REAL SEGMENT NORMALIZATION TEST")
print("=" * 60)

for split in ["train", "test"]:

    total = 0
    valid = 0
    skipped_gaps = 0
    zero_std = 0
    invalid = 0

    for path in sorted((DATA / "pose" / split).glob("*.json")):

        with open(path, encoding="utf-8") as f:
            data = json.load(f)

        for frames in data.values():

            keys = sorted(frames, key=int)

            for start in range(0, len(keys) - SEG_LEN + 1, STRIDE):

                total += 1
                window = keys[start:start + SEG_LEN]
                ids = np.array([int(k) for k in window])

                if not np.all(np.diff(ids) == 1):
                    skipped_gaps += 1
                    continue

                points = np.array([
                    frames[k]["keypoints"]
                    for k in window
                ], dtype=np.float64).reshape(1, 24, 17, 3)

                if points[..., 1].std() == 0:
                    zero_std += 1
                    continue

                normalized = normalize_pose(points)

                if np.isfinite(normalized).all():
                    valid += 1
                else:
                    invalid += 1

    print("\nSplit:", split)
    print("Candidate segments:", total)
    print("Valid normalized segments:", valid)
    print("Skipped discontinuous segments:", skipped_gaps)
    print("Zero standard deviation:", zero_std)
    print("Nonfinite normalized segments:", invalid)

print("\nSegment quality audit completed!")