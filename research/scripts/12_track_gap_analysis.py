from pathlib import Path
import json
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parents[1]

DATA = ROOT / "dataset_processed" / "PoseLift"
RESULTS = ROOT / "results"
GRAPHS = RESULTS / "graphs"

GRAPHS.mkdir(parents=True, exist_ok=True)

records = []

print("=" * 65)
print("POSELIFT TRACK GAP ANALYSIS")
print("=" * 65)

for split in ["train", "test"]:

    files = sorted(
        (DATA / "pose" / split).glob("*.json")
    )

    for path in files:

        with open(path, encoding="utf-8") as f:
            data = json.load(f)

        for frames in data.values():

            ids = sorted(int(k) for k in frames)

            for difference in np.diff(ids):

                missing = int(difference - 1)

                if missing <= 0:
                    continue

                if missing <= 2:
                    category = "1-2"
                elif missing <= 5:
                    category = "3-5"
                elif missing <= 10:
                    category = "6-10"
                elif missing <= 30:
                    category = "11-30"
                else:
                    category = "31+"

                records.append({
                    "split": split,
                    "gap_length": missing,
                    "category": category
                })

df = pd.DataFrame(
    records,
    columns=["split", "gap_length", "category"]
)

categories = [
    "1-2", "3-5", "6-10", "11-30", "31+"
]

summary = (
    df.groupby(["split", "category"])
    .agg(
        gap_events=("gap_length", "size"),
        missing_frames=("gap_length", "sum")
    )
    .reset_index()
)

for split in ["train", "test"]:

    part = df[df["split"] == split]

    print("\n" + "=" * 65)
    print(split.upper())
    print("=" * 65)

    print("Total gap events:", len(part))
    print("Total missing frames:", part["gap_length"].sum())

    print("\nGAP LENGTH STATISTICS")
    print(part["gap_length"].describe())

    print("\nGAP DISTRIBUTION")
    print(
        summary[summary["split"] == split]
        .to_string(index=False)
    )

df.to_csv(
    RESULTS / "track_gap_details.csv",
    index=False
)

summary.to_csv(
    RESULTS / "track_gap_summary.csv",
    index=False
)

chart = (
    df.groupby(["category", "split"])
    .size()
    .unstack(fill_value=0)
    .reindex(categories, fill_value=0)
)

chart.plot(
    kind="bar",
    figsize=(9, 5)
)

plt.title("PoseLift Track Gap Distribution")
plt.xlabel("Missing Frames per Gap")
plt.ylabel("Number of Gap Events")
plt.xticks(rotation=0)
plt.tight_layout()

plt.savefig(
    GRAPHS / "09_track_gap_distribution.png",
    dpi=300
)

plt.close()

print("\nTotal missing frames:", df["gap_length"].sum())
print("Results saved successfully!")