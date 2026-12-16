from pathlib import Path
import pandas as pd
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / "results"
GRAPHS = RESULTS / "graphs"

GRAPHS.mkdir(exist_ok=True)

quality = pd.read_csv(
    RESULTS / "keypoint_quality_summary.csv"
)

labels = pd.read_csv(
    RESULTS / "label_analysis_summary.csv"
)

missing = pd.read_csv(
    RESULTS / "missing_values_summary.csv"
)

alignment = pd.read_csv(
    RESULTS / "frame_label_alignment.csv"
)

plt.style.use("ggplot")


def save_graph(filename):
    plt.tight_layout()
    plt.savefig(
        GRAPHS / filename,
        dpi=300,
        bbox_inches="tight"
    )
    plt.close()
    print("Saved:", filename)


# GRAPH 1: Train/Test JSON distribution

plt.figure(figsize=(7, 5))

bars = plt.bar(
    ["Train", "Test"],
    [104, 47],
    color=["steelblue", "orange"]
)

plt.bar_label(bars, padding=3)
plt.title("PoseLift Dataset Split")
plt.ylabel("Number of JSON Files")

save_graph("01_dataset_split.png")


# GRAPH 2: Person-frame distribution

records = quality[
    quality["metric"] == "Person-frame records"
]

plt.figure(figsize=(7, 5))

bars = plt.bar(
    records["split"],
    records["value"],
    color=["steelblue", "orange"]
)

plt.bar_label(bars, fmt="%.0f")
plt.title("Person-Frame Record Distribution")
plt.ylabel("Number of Records")

save_graph("02_person_frame_distribution.png")


# GRAPH 3: Test label distribution

normal = labels["target_0"].sum()
abnormal = labels["target_1"].sum()

plt.figure(figsize=(7, 6))

plt.pie(
    [normal, abnormal],
    labels=["Normal (0)", "Abnormal (1)"],
    autopct="%1.2f%%",
    colors=["steelblue", "orange"],
    startangle=90
)

plt.title("Test Label Distribution")

save_graph("03_label_distribution.png")


# GRAPH 4: Missing confidence values

plt.figure(figsize=(7, 5))

bars = plt.bar(
    missing["split"],
    missing["nan_confidence"],
    color=["orange", "steelblue"]
)

plt.bar_label(bars, padding=3)
plt.title("Missing Confidence Values")
plt.ylabel("Number of NaN Values")

save_graph("04_missing_confidence.png")


# GRAPH 5: Mean confidence

confidence = quality[
    quality["metric"] == "Mean confidence"
]

plt.figure(figsize=(7, 5))

bars = plt.bar(
    confidence["split"],
    confidence["value"],
    color=["steelblue", "orange"]
)

plt.bar_label(bars, fmt="%.3f")
plt.ylim(0, 1)
plt.title("Mean Keypoint Confidence")
plt.ylabel("Confidence")

save_graph("05_mean_confidence.png")


# GRAPH 6: Overall pose coverage

total_frames = alignment["label_frames"].sum()
pose_frames = alignment["unique_pose_frames"].sum()

missing_frames = total_frames - pose_frames

plt.figure(figsize=(7, 6))

plt.pie(
    [pose_frames, missing_frames],
    labels=["With Pose", "Without Pose"],
    autopct="%1.2f%%",
    colors=["steelblue", "orange"],
    startangle=90
)

plt.title("Test Frame Pose Coverage")

save_graph("06_pose_coverage.png")


# GRAPH 7: Label count distribution

plt.figure(figsize=(9, 5))

plt.hist(
    labels["total_values"],
    bins=15,
    color="steelblue",
    edgecolor="black"
)

plt.title("Test Video Frame Count Distribution")
plt.xlabel("Number of Frames")
plt.ylabel("Number of Videos")

save_graph("07_frame_count_distribution.png")


# GRAPH 8: Coverage distribution

alignment["coverage_percent"] = (
    alignment["unique_pose_frames"]
    / alignment["label_frames"] * 100
)

plt.figure(figsize=(9, 5))

plt.hist(
    alignment["coverage_percent"],
    bins=15,
    color="steelblue",
    edgecolor="black"
)

plt.title("Pose Coverage Distribution")
plt.xlabel("Coverage (%)")
plt.ylabel("Number of Videos")

save_graph("08_coverage_distribution.png")


# SAVE COVERAGE METADATA

alignment.to_csv(
    RESULTS / "pose_coverage_summary.csv",
    index=False
)

print("\n" + "=" * 60)
print("POSELIFT EDA SUMMARY")
print("=" * 60)

print("Total test frames:", total_frames)
print("Frames with pose:", pose_frames)
print("Frames without pose:", missing_frames)

print(
    "Overall coverage (%):",
    round(pose_frames / total_frames * 100, 2)
)

print("\nCOVERAGE STATISTICS")
print(alignment["coverage_percent"].describe())

print("\nAll 8 graphs saved successfully!")
print("Graph directory:", GRAPHS)