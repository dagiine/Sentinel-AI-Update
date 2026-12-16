from pathlib import Path
import numpy as np
import pandas as pd

from sklearn.metrics import (
    roc_auc_score,
    average_precision_score,
    precision_score,
    recall_score,
    f1_score,
    accuracy_score,
    confusion_matrix,
    roc_curve
)

root = Path("results/evaluation")

files = sorted(
    (root / "stg_nf_8epoch_frame_scores").glob("*.csv")
)

df = pd.concat([
    pd.read_csv(f, header=None, names=["label", "score"])
    for f in files
], ignore_index=True)

y = df["label"].astype(int).to_numpy()
scores = df["score"].to_numpy()

fpr, tpr, thresholds = roc_curve(y, scores)
idx = np.argmin(np.abs(fpr - (1 - tpr)))
threshold = thresholds[idx]

pred = (scores >= threshold).astype(int)

tn, fp, fn, tp = confusion_matrix(
    y, pred, labels=[0, 1]
).ravel()

result = pd.DataFrame([{
    "Model": "STG-NF",
    "Epochs": 8,
    "Evaluation": "Exported scores",
    "Positive_Class": "Normal",
    "Samples": len(y),
    "ROC_AUC": roc_auc_score(y, scores),
    "AP": average_precision_score(y, scores),
    "Precision": precision_score(y, pred),
    "Recall": recall_score(y, pred),
    "F1": f1_score(y, pred),
    "Accuracy": accuracy_score(y, pred),
    "TP": tp,
    "TN": tn,
    "FP": fp,
    "FN": fn,
    "Threshold": threshold,
    "Threshold_Source": "Test EER - descriptive only"
}])

result.to_csv(
    root / "stg_nf_classification_metrics.csv",
    index=False
)

print(result.T.to_string(header=False))
print("Evaluation completed.")
