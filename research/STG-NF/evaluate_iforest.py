from pathlib import Path
import numpy as np
import pandas as pd

from sklearn.metrics import (
    roc_auc_score,
    average_precision_score,
    precision_recall_curve,
    auc
)

from args import init_parser, init_sub_args
from dataset import get_dataset_and_loader
from utils.scoring_utils import get_dataset_scores, smooth_scores

args = init_parser().parse_args([
    "--dataset", "PoseLift",
    "--device", "cpu",
    "--num_workers", "0",
    "--batch_size", "16",
    "--num_transform", "1",
    "--seed", "42"
])

args, _ = init_sub_args(args)

datasets, _ = get_dataset_and_loader(
    args, [lambda x: x], only_test=True
)

scores = np.load("iforest_test_scores.npy")
metadata = datasets["test"].segs_meta

assert len(scores) == len(metadata)
assert np.isfinite(scores).all()

gt_arr, score_arr = get_dataset_scores(
    -scores,
    metadata,
    args=args,
    save_results=False
)

score_arr = smooth_scores(score_arr)

y = np.concatenate(gt_arr)
s = np.concatenate(score_arr)

assert len(y) == len(s)
assert np.isfinite(s).all()

precision, recall, _ = precision_recall_curve(y, s)

result = pd.DataFrame([{
    "Model": "Isolation Forest",
    "Dataset": "PoseLift",
    "Evaluation": "Original scoring pipeline",
    "Frames": len(y),
    "Positive_Class": "Normal",
    "ROC_AUC": roc_auc_score(y, s),
    "PR_AUC_Normal": auc(recall, precision),
    "AP_Normal": average_precision_score(y, s),
    "AP_Abnormal": average_precision_score(1-y, -s)
}])

out = Path("../results/evaluation")
out.mkdir(parents=True, exist_ok=True)

result.to_csv(
    out / "iforest_poselift_evaluation.csv",
    index=False
)

print(result.T.to_string(header=False))
print("Academic evaluation: COMPLETED")
