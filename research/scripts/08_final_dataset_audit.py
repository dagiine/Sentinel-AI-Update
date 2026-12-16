from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / "results"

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

leakage = pd.read_csv(
    RESULTS / "leakage_audit_summary.csv"
)


def q(split, metric):
    return float(
        quality.loc[
            (quality["split"] == split) &
            (quality["metric"] == metric),
            "value"
        ].iloc[0]
    )


def l(metric):
    return int(
        leakage.loc[
            leakage["metric"] == metric,
            "value"
        ].iloc[0]
    )


train_records = int(q("train", "Person-frame records"))
test_records = int(q("test", "Person-frame records"))

total_records = train_records + test_records

normal = int(labels["target_0"].sum())
abnormal = int(labels["target_1"].sum())

total_labels = normal + abnormal

pose_frames = int(alignment["unique_pose_frames"].sum())
label_frames = int(alignment["label_frames"].sum())

nan_total = int(missing["nan_total"].sum())
affected_records = int(missing["affected_record"].sum())

summary = [
    ["Train JSON files", l("Train files")],
    ["Test JSON files", l("Test files")],
    ["Total JSON files", l("Train files") + l("Test files")],
    ["NPY label files", len(labels)],

    ["Train person-frame records", train_records],
    ["Test person-frame records", test_records],
    ["Total person-frame records", total_records],

    ["Total keypoints",
     int(q("train", "Parsed keypoints") +
         q("test", "Parsed keypoints"))],

    ["Invalid pose records",
     int(q("train", "Invalid records") +
         q("test", "Invalid records"))],

    ["Missing keypoints",
     int(q("train", "Missing keypoints") +
         q("test", "Missing keypoints"))],

    ["NaN X coordinates", int(missing["nan_x"].sum())],
    ["NaN Y coordinates", int(missing["nan_y"].sum())],
    ["NaN confidence values", nan_total],
    ["Affected person-frame records", affected_records],

    ["Affected records (%)",
     round(affected_records / total_records * 100, 2)],

    ["Completely empty records",
     int(missing["all_nan"].sum())],

    ["Invalid confidence",
     int(missing["invalid_confidence"].sum())],

    ["Train mean confidence",
     round(q("train", "Mean confidence"), 4)],

    ["Test mean confidence",
     round(q("test", "Mean confidence"), 4)],

    ["Total test frame labels", total_labels],
    ["Target 0", normal],
    ["Target 1", abnormal],

    ["Target 0 (%)",
     round(normal / total_labels * 100, 2)],

    ["Target 1 (%)",
     round(abnormal / total_labels * 100, 2)],

    ["Class imbalance ratio",
     round(max(normal, abnormal) /
           min(normal, abnormal), 2)],

    ["Frames with pose", pose_frames],
    ["Frames without pose", label_frames - pose_frames],

    ["Overall pose coverage (%)",
     round(pose_frames / label_frames * 100, 2)],

    ["Mean coverage per video (%)",
     round(
         (alignment["unique_pose_frames"] /
          alignment["label_frames"]).mean() * 100,
         2
     )],

    ["Zero-based frame index errors",
     int(alignment["zero_based_out_of_range"].sum())],

    ["Overlapping video IDs", l("Overlapping video IDs")],
    ["Overlapping SHA-256 hashes", l("Overlapping hashes")],
    ["Train duplicates", l("Train duplicates")],
    ["Test duplicates", l("Test duplicates")]
]

df = pd.DataFrame(
    summary,
    columns=["Metric", "Result"]
)

print("=" * 65)
print("POSELIFT - FINAL DATASET AUDIT")
print("=" * 65)

print(df.to_string(index=False))

df.to_csv(
    RESULTS / "final_dataset_audit.csv",
    index=False
)

print("\nFinal dataset audit saved successfully!")