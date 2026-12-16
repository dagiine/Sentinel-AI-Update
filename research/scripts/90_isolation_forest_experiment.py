from pathlib import Path
from time import perf_counter

import numpy as np
import pandas as pd

from sklearn.ensemble import IsolationForest
from sklearn.metrics import (
    roc_auc_score,
    average_precision_score,
    precision_score,
    recall_score,
    f1_score
)

rng = np.random.default_rng(42)

# Synthetic motion measurements
train = rng.normal(0, 1, (5000, 20))
validation = rng.normal(0, 1, (1000, 20))

normal = rng.normal(0, 1, (1500, 20))
unusual = rng.normal(0, 2, (500, 20))

test = np.vstack([normal, unusual])
labels = np.array([0] * 1500 + [1] * 500)

model = IsolationForest(
    n_estimators=100,
    random_state=42,
    n_jobs=-1
)

start = perf_counter()
model.fit(train)
training_time = perf_counter() - start

validation_scores = -model.score_samples(validation)
threshold = np.quantile(validation_scores, 0.95)

scores = -model.score_samples(test)
predictions = (scores >= threshold).astype(int)

results = {
    "Model": "Isolation Forest",
    "Dataset": "Synthetic",
    "ROC_AUC": roc_auc_score(labels, scores),
    "Average_Precision": average_precision_score(labels, scores),
    "Precision": precision_score(labels, predictions),
    "Recall": recall_score(labels, predictions),
    "F1": f1_score(labels, predictions),
    "Training_Seconds": training_time
}

df = pd.DataFrame([results])

output = Path("results/evaluation")
output.mkdir(parents=True, exist_ok=True)

df.to_csv(
    output / "isolation_forest_synthetic.csv",
    index=False
)

print(df.to_string(index=False))
print("Experiment completed successfully!")
