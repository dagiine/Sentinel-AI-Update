from pathlib import Path
import pandas as pd
import matplotlib.pyplot as plt

root = Path("results/evaluation")
graphs = Path("results/graphs")

graphs.mkdir(parents=True, exist_ok=True)

df = pd.read_csv(
    root / "poselift_two_model_comparison.csv"
)

ax = df.set_index("Model")[
    ["ROC_AUC", "PR_AUC_Normal"]
].plot(
    kind="bar",
    figsize=(9, 6),
    color=["#2563eb", "#16a34a"],
    rot=0,
    width=0.55
)

ax.set_ylim(0, 1.1)
ax.set_ylabel("Score")
ax.set_xlabel("")
ax.set_title("PoseLift - Model Performance Comparison")
ax.legend(["ROC-AUC", "PR-AUC (Normal)"])
ax.grid(axis="y", alpha=0.2)

for container in ax.containers:
    ax.bar_label(container, fmt="%.4f", padding=4)

plt.tight_layout()
plt.savefig(
    graphs / "17_final_model_comparison.png",
    dpi=300
)
plt.close()

print("Model comparison graph: SAVED")
