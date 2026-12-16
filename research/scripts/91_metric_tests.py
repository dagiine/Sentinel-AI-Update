import importlib
import numpy as np

metrics = importlib.import_module("44_evaluation_metrics")

evaluate = metrics.evaluate_scores

result = evaluate(
    [0, 0, 1, 1],
    [0.1, 0.2, 0.8, 0.9],
    0.5
)

assert result["ROC_AUC"] == 1.0
assert result["Average_Precision"] == 1.0
assert result["Precision"] == 1.0
assert result["Recall"] == 1.0
assert result["F1"] == 1.0
assert result["Confusion_Matrix"] == [[2, 0], [0, 2]]

print("Perfect prediction test: PASS")

result = evaluate(
    [0, 0, 1, 1],
    [0.1, 0.8, 0.4, 0.9],
    0.5
)

assert np.isclose(result["Precision"], 0.5)
assert np.isclose(result["Recall"], 0.5)
assert np.isclose(result["F1"], 0.5)
assert result["Confusion_Matrix"] == [[1, 1], [1, 1]]

print("Imperfect prediction test: PASS")
print("All metric tests: PASS")
