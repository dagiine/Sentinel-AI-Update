from pathlib import Path
import pandas as pd
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "results"

one = pd.read_csv(
    RESULTS / "evaluation/stg_nf_1epoch_loss.csv"
)

eight = pd.read_csv(
    RESULTS / "evaluation/stg_nf_8epoch_loss.csv"
)

plt.figure(figsize=(12, 6))

for df, name, color in [
    (one, "STG-NF - 1 Epoch", "#64748b"),
    (eight, "STG-NF - 8 Epochs", "#0891b2")
]:
    plt.plot(
        df["step"], df["loss"],
        color=color, alpha=0.15
    )

    plt.plot(
        df["step"],
        df["loss"].rolling(100, min_periods=1).mean(),
        label=name,
        color=color,
        linewidth=2
    )

plt.title("STG-NF Training Loss Comparison")
plt.xlabel("Training Step")
plt.ylabel("NLL Loss")
plt.legend()
plt.grid(alpha=0.25)
plt.tight_layout()

plt.savefig(
    RESULTS / "graphs/11_stg_nf_training_comparison.png",
    dpi=300
)

plt.close()

print("Training comparison graph saved successfully!")