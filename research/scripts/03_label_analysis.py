from pathlib import Path
from collections import Counter
import numpy as np
import csv

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "dataset" / "Json_files" / "data" / "PoseLift"
RESULTS = ROOT / "results"

label_files = sorted(
    (DATA / "gt" / "test_frame_mask").glob("*.npy")
)

print("=" * 60)
print("POSELIFT NPY LABEL ANALYSIS")
print("=" * 60)

total_counts = Counter()
shape_counts = Counter()
dtype_counts = Counter()

total_nan = 0
total_inf = 0
total_invalid = 0

invalid_files = []
empty_files = []
summary = []

for path in label_files:

    try:
        labels = np.load(path, allow_pickle=False)
    except Exception as e:
        invalid_files.append(path.name)
        print("Failed:", path.name, str(e))
        continue

    shape_counts[labels.ndim] += 1
    dtype_counts[str(labels.dtype)] += 1

    if labels.size == 0:
        empty_files.append(path.name)
        continue

    if labels.dtype.kind not in "biuf":
        invalid_files.append(path.name)
        continue

    values = labels.flatten()

    nan_count = int(np.isnan(values).sum())
    inf_count = int(np.isinf(values).sum())

    invalid_count = int(
        (~np.isin(values, [0, 1])
         & np.isfinite(values)).sum()
    )

    normal = int((values == 0).sum())
    abnormal = int((values == 1).sum())

    total_counts[0] += normal
    total_counts[1] += abnormal

    total_nan += nan_count
    total_inf += inf_count
    total_invalid += invalid_count

    summary.append({
        "video_id": path.stem,
        "shape": str(labels.shape),
        "dtype": str(labels.dtype),
        "total_values": labels.size,
        "target_0": normal,
        "target_1": abnormal,
        "nan_values": nan_count,
        "inf_values": inf_count,
        "invalid_values": invalid_count
    })

print("Total NPY files:", len(label_files))
print("Invalid files:", len(invalid_files))
print("Empty files:", len(empty_files))

print("\nARRAY DIMENSIONS")
print(dict(shape_counts))

print("\nDATA TYPES")
print(dict(dtype_counts))

print("\nLABEL QUALITY")
print("NaN values:", total_nan)
print("Infinity values:", total_inf)
print("Invalid label values:", total_invalid)

normal = total_counts[0]
abnormal = total_counts[1]
total = normal + abnormal

print("\nTARGET DISTRIBUTION")
print("Total binary labels:", total)
print("Target 0:", normal)
print("Target 1:", abnormal)

if total:
    print("Target 0 (%):",
          round(normal / total * 100, 2))
    print("Target 1 (%):",
          round(abnormal / total * 100, 2))

if min(normal, abnormal) > 0:
    print("Class imbalance ratio:",
          round(max(normal, abnormal) /
                min(normal, abnormal), 2))

print("\nFIRST 10 LABEL FILES")

for row in summary[:10]:
    print(row)

RESULTS.mkdir(exist_ok=True)

output = RESULTS / "label_analysis_summary.csv"

if summary:
    with open(output, "w", newline="",
              encoding="utf-8") as f:

        writer = csv.DictWriter(
            f, fieldnames=summary[0].keys()
        )

        writer.writeheader()
        writer.writerows(summary)

    print("\nResults saved successfully!")
    print(output)