import pandas as pd
from pathlib import Path

root = Path("results/evaluation")

stg = pd.DataFrame([{
    "Model": "STG-NF",
    "Dataset": "PoseLift",
    "Frames": 4846,
    "ROC_AUC": 0.6657844887855942,
    "PR_AUC_Normal": 0.8400139985901436
}])

iso = pd.read_csv(
    root / "iforest_poselift_evaluation.csv"
)

columns = [
    "Model",
    "Dataset",
    "Frames",
    "ROC_AUC",
    "PR_AUC_Normal"
]

comparison = pd.concat([
    stg[columns],
    iso[columns]
], ignore_index=True)

comparison.to_csv(
    root / "poselift_two_model_comparison.csv",
    index=False
)

print(comparison.to_string(index=False))
