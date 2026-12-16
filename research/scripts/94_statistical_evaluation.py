from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score

root = Path("results/evaluation")

files = sorted(
    (root / "stg_nf_8epoch_frame_scores").glob("*.csv")
)

clips = [
    pd.read_csv(f, header=None, names=["label", "score"])
    for f in files
]

rng = np.random.default_rng(42)
values = []

for _ in range(2000):
    indices = rng.integers(0, len(clips), len(clips))

    sample = pd.concat(
        [clips[i] for i in indices],
        ignore_index=True
    )

    if sample["label"].nunique() != 2:
        continue

    values.append(
        roc_auc_score(sample["label"], sample["score"])
    )

lower, upper = np.percentile(values, [2.5, 97.5])

result = pd.DataFrame([{
    "Model": "STG-NF",
    "Evaluation": "Exported scores",
    "Bootstrap_Unit": "Clip",
    "Bootstrap_Iterations": len(values),
    "ROC_AUC_Mean": np.mean(values),
    "CI_95_Lower": lower,
    "CI_95_Upper": upper
}])

result.to_csv(
    root / "stg_nf_confidence_interval.csv",
    index=False
)

print(result.T.to_string(header=False))
print("Statistical evaluation: COMPLETED")
