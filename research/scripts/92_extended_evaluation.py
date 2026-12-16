from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.metrics import (
    roc_auc_score,
    average_precision_score,
    precision_recall_curve,
    auc
)

root = Path("results/evaluation")
files = sorted(
    (root / "stg_nf_8epoch_frame_scores").glob("*.csv")
)

assert len(files) == 47

df = pd.concat([
    pd.read_csv(f, header=None, names=["label", "score"])
    for f in files
], ignore_index=True)

assert len(df) == 4846
assert np.isfinite(df["score"]).all()
assert set(df["label"].unique()) == {0, 1}

y = df["label"].astype(int)
scores = df["score"]

precision, recall, _ = precision_recall_curve(y, scores)

result = {
    "Model": "STG-NF",
    "Epochs": 8,
    "Evaluated_Frames": len(df),
    "ROC_AUC": roc_auc_score(y, scores),
    "PR_AUC_Normal": auc(recall, precision),
    "AP_Normal": average_precision_score(y, scores),
    "AP_Abnormal": average_precision_score(1-y, -scores),
    "Normal_Prevalence": y.mean(),
    "Abnormal_Prevalence": 1-y.mean()
}

out = pd.DataFrame([result])
out.to_csv(
    root / "stg_nf_extended_evaluation.csv",
    index=False
)

print(out.T.to_string(header=False))
print("Extended evaluation: COMPLETED")
