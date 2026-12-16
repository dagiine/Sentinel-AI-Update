from pathlib import Path
import pandas as pd
import matplotlib.pyplot as plt

from sklearn.metrics import (
    RocCurveDisplay,
    PrecisionRecallDisplay
)

root = Path("results/evaluation")
graphs = Path("results/graphs")

files = sorted(
    (root / "stg_nf_8epoch_frame_scores").glob("*.csv")
)

df = pd.concat([
    pd.read_csv(f, header=None, names=["label", "score"])
    for f in files
], ignore_index=True)

y = df["label"].astype(int)
scores = df["score"]

fig, ax = plt.subplots(figsize=(8, 6))

RocCurveDisplay.from_predictions(y, scores, ax=ax)

ax.plot([0, 1], [0, 1], "--", color="gray")
ax.set_title("STG-NF - ROC Curve (Exported Scores)")

plt.tight_layout()
plt.savefig(graphs / "14_stg_nf_roc_curve.png", dpi=300)
plt.close()

fig, ax = plt.subplots(figsize=(8, 6))

PrecisionRecallDisplay.from_predictions(
    y, scores, ax=ax
)

ax.axhline(y.mean(), linestyle="--", color="gray",
           label="Normal prevalence")

ax.set_title("STG-NF - Precision Recall Curve (Normal)")
ax.legend()

plt.tight_layout()
plt.savefig(graphs / "15_stg_nf_pr_curve.png", dpi=300)
plt.close()

print("ROC curve: SAVED")
print("PR curve: SAVED")
