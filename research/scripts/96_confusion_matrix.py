from pathlib import Path
import pandas as pd
import matplotlib.pyplot as plt
from sklearn.metrics import ConfusionMatrixDisplay
import numpy as np

root = Path("results/evaluation")
graphs = Path("results/graphs")
graphs.mkdir(parents=True, exist_ok=True)

r = pd.read_csv(
    root / "stg_nf_classification_metrics.csv"
).iloc[0]

cm = np.array([
    [r["TN"], r["FP"]],
    [r["FN"], r["TP"]]
], dtype=int)

fig, ax = plt.subplots(figsize=(7, 6))

ConfusionMatrixDisplay(
    confusion_matrix=cm,
    display_labels=["Abnormal", "Normal"]
).plot(ax=ax, cmap="Blues", colorbar=False)

ax.set_title("STG-NF - Confusion Matrix")

plt.tight_layout()
plt.savefig(
    graphs / "16_stg_nf_confusion_matrix.png",
    dpi=300
)
plt.close()

print("Confusion Matrix: SAVED")
