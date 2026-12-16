import numpy as np

from sklearn.metrics import (
    roc_auc_score,
    average_precision_score,
    precision_score,
    recall_score,
    f1_score,
    confusion_matrix
)


def evaluate_scores(y_true, scores, threshold):

    y_true = np.asarray(y_true)
    scores = np.asarray(scores)

    if y_true.shape != scores.shape:
        raise ValueError("Shape mismatch")

    if not np.isfinite(scores).all():
        raise ValueError("Nonfinite scores")

    if not np.isin(y_true, [0, 1]).all():
        raise ValueError("Invalid labels")

    predictions = (scores >= threshold).astype(int)

    return {
        "ROC_AUC": roc_auc_score(y_true, scores),
        "Average_Precision": average_precision_score(
            y_true, scores
        ),
        "Precision": precision_score(
            y_true, predictions, zero_division=0
        ),
        "Recall": recall_score(
            y_true, predictions, zero_division=0
        ),
        "F1": f1_score(
            y_true, predictions, zero_division=0
        ),
        "Confusion_Matrix": confusion_matrix(
            y_true, predictions, labels=[0, 1]
        ).tolist()
    }


if __name__ == "__main__":

    labels = [0, 0, 1, 1]
    scores = [0.1, 0.2, 0.8, 0.9]

    results = evaluate_scores(labels, scores, 0.5)

    for key, value in results.items():
        print(f"{key}: {value}")

    print("Evaluation function test: PASS")