import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.metrics import (
    average_precision_score,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from args import init_parser, init_sub_args
from dataset import get_dataset_and_loader


def extract_segment_features(segs: np.ndarray) -> np.ndarray:
    """
    segs: (N, C=3, T=24, V=18) -> (N, F)
    Ð¥Ó©Ð´Ó©Ð»Ð³Ó©Ó©Ð½Ð¸Ð¹ Ñ…ÑƒÑ€Ð´ (frame-to-frame diff), Ð´ÑƒÐ½Ð´Ð°Ð¶, ÑÑ‚Ð°Ð½Ð´Ð°Ñ€Ñ‚ Ñ…Ð°Ð·Ð°Ð¹Ð»Ñ‚, Ð´Ð°Ð»Ð°Ð¹Ñ†Ñ‹Ð³ Ð³Ð°Ñ€Ð³Ð°Ð½Ð°.
    """
    # (N, T, V, C) Ð±Ð¾Ð»Ð³Ð¾Ð¶ Ñ…Ó©Ñ€Ð²Ò¯Ò¯Ð»Ð½Ñ
    x = np.transpose(segs, (0, 2, 3, 1))  # (N, 24, 18, 3)
    xy = x[..., :2]  # (N, 24, 18, 2)
    conf = x[..., 2]  # (N, 24, 18)

    # ÐšÐ°Ð´Ñ€ Ñ…Ð¾Ð¾Ñ€Ð¾Ð½Ð´Ñ‹Ð½ ÑˆÐ¸Ð»Ð¶Ð¸Ð»Ñ‚ (velocity) Ð±Ð° Ñ…ÑƒÑ€Ð´Ð°Ñ‚Ð³Ð°Ð» (acceleration)
    vel = np.diff(xy, axis=1)  # (N, 23, 18, 2)
    speed = np.linalg.norm(vel, axis=-1)  # (N, 23, 18)
    acc = np.diff(speed, axis=1)  # (N, 22, 18)

    feats = [
        xy.mean(axis=(1, 2)),
        xy.std(axis=(1, 2)),
        speed.mean(axis=(1, 2)),
        speed.std(axis=(1, 2)),
        speed.max(axis=(1, 2)),
        np.percentile(speed, 90, axis=(1, 2)),
        acc.mean(axis=(1, 2)),
        acc.std(axis=(1, 2)),
        conf.mean(axis=(1, 2)),
        conf.min(axis=(1, 2)),
    ]
    return np.column_stack(feats).astype(np.float64)


def main():
    args = init_parser().parse_args([
        "--dataset", "PoseLift",
        "--device", "cpu",
        "--num_workers", "0",
        "--batch_size", "16",
        "--num_transform", "1",
        "--seed", "42",
    ])
    args, _ = init_sub_args(args)
    datasets, _ = get_dataset_and_loader(args, [lambda x: x])

    train_segs = datasets["train"].segs_data_np
    test_segs = datasets["test"].segs_data_np

    X_train = extract_segment_features(train_segs)
    X_test = extract_segment_features(test_segs)

    X_train = np.nan_to_num(X_train, nan=0.0, posinf=0.0, neginf=0.0)
    X_test = np.nan_to_num(X_test, nan=0.0, posinf=0.0, neginf=0.0)

    clf = IsolationForest(
        n_estimators=200,
        contamination="auto",
        random_state=42,
        n_jobs=-1,
    )
    clf.fit(X_train)

    # decision_function: Ð¸Ñ… ÑƒÑ‚Ð³Ð° Ð½ÑŒ Ð¸Ð»Ò¯Ò¯ normal, Ð±Ð°Ð³Ð° ÑƒÑ‚Ð³Ð° Ð½ÑŒ Ð¸Ð»Ò¯Ò¯ anomaly
    # anomaly_score: Ð¸Ñ… ÑƒÑ‚Ð³Ð° Ð½ÑŒ Ð¸Ð»Ò¯Ò¯ abnormal (1) Ð±Ð°Ð¹Ñ…Ð°Ð°Ñ€ ÑƒÑ€Ð²ÑƒÑƒÐ»Ð½Ð°
    train_anom_score = -clf.decision_function(X_train)
    test_anom_score = -clf.decision_function(X_test)

    print("X_train shape:", X_train.shape)
    print("X_test shape :", X_test.shape)
    print(
        "Test anomaly score min/median/max:",
        round(float(test_anom_score.min()), 4),
        round(float(np.median(test_anom_score)), 4),
        round(float(test_anom_score.max()), 4),
    )

    np.save("iforest_train_scores.npy", train_anom_score)
    np.save("iforest_test_scores.npy", test_anom_score)
    print("Saved iforest_train_scores.npy and iforest_test_scores.npy")


if __name__ == "__main__":
    main()
