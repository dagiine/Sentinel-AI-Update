from pathlib import Path
import pandas as pd
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "results"

df = pd.read_csv(
    RESULTS / "evaluation/stg_nf_training_comparison.csv"
)

comparison = pd.DataFrame({
    "Experiment": ["1 Epoch", "8 Epochs", "WACV 2025"],
    "ROC-AUC": [*df["ROC_AUC"], 0.6746],
    "PR-AUC": [*df["PR_AUC"], 0.8406],
    "EER": [*df["EER"], 0.39]
})

comparison.to_csv(
    RESULTS / "evaluation/stg_nf_benchmark_comparison.csv",
    index=False
)

ax = comparison.set_index("Experiment").plot(
    kind="bar",
    figsize=(10, 6),
    color=["#2563eb", "#16a34a", "#f59e0b"],
    rot=0
)

for container in ax.containers:
    ax.bar_label(container, fmt="%.3f", fontsize=9)

ax.set_title("STG-NF Benchmark Comparison")
ax.set_ylabel("Score")
ax.set_ylim(0, 1)
ax.grid(axis="y", alpha=0.2)

plt.tight_layout()
plt.savefig(
    RESULTS / "graphs/12_stg_nf_benchmark_comparison.png",
    dpi=300
)
plt.close()

print(comparison.to_string(index=False))
print("Benchmark comparison saved successfully!")