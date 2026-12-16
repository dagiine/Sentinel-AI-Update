import numpy as np
import pandas as pd

from evaluate_iforest import y, s, out

from sklearn.metrics import (
    roc_curve,
    precision_score,
    recall_score,
    f1_score,
    accuracy_score,
    confusion_matrix
)

fpr, tpr, thresholds = roc_curve(y, s)

idx = np.argmin(np.abs(fpr - (1-tpr)))
threshold = thresholds[idx]

pred = (s >= threshold).astype(int)

tn, fp, fn, tp = confusion_matrix(
    y, pred, labels=[0, 1]
).ravel()

result = pd.DataFrame([{
    "Model": "Isolation Forest",
    "Evaluation": "Original scoring pipeline",
    "Positive_Class": "Normal",
    "Precision": precision_score(y, pred),
    "Recall": recall_score(y, pred),
    "F1": f1_score(y, pred),
    "Accuracy": accuracy_score(y, pred),
    "EER": fpr[idx],
    "TP": tp,
    "TN": tn,
    "FP": fp,
    "FN": fn,
    "Threshold": threshold,
    "Threshold_Source": "Test EER - descriptive only"
}])

result.to_csv(
    out / "iforest_classification_metrics.csv",
    index=False
)

print(result.T.to_string(header=False))
print("Isolation Forest evaluation: COMPLETED")
