# PoseLift ML Handover — Checkpoint 2

Team 10 | Data & ML Engineering | 2026-12-04

## Dataset
- Train: 104 JSON, 11,268 segments
- Test: 47 JSON, 2,942 segments
- Input: (N, 3, 24, 18)
- Evaluation: 4,846 frames (3,312 normal; 1,534 abnormal)

## Final two-model results
Original scoring pipeline, after Gaussian smoothing; positive class: Normal.

| Model | ROC-AUC | PR-AUC Normal | EER |
|---|---:|---:|---:|
| STG-NF (8 epochs) | 0.665784 | 0.840014 | 0.378096 |
| Isolation Forest | 0.654435 | 0.829356 | 0.411995 |

STG-NF training time: 1321.2 seconds. Isolation Forest: 12 features, 200 trees, seed 42; training time not separately recorded.

## Additional evaluation
| Model / score method | Precision | Recall | F1 | Accuracy |
|---|---:|---:|---:|---:|
| STG-NF / exported | 0.791073 | 0.636775 | 0.705587 | 0.636814 |
| Isolation Forest / smoothed | 0.755039 | 0.588164 | 0.661236 | 0.588114 |

STG-NF exported scores: ROC-AUC 0.703593; PR-AUC 0.821354; AP Normal 0.848892; AP Abnormal 0.469578. Clip bootstrap (2,000 iterations): mean ROC-AUC 0.685270, 95% CI [0.504227, 0.810077]. Isolation Forest smoothed scores: AP Normal 0.824739; AP Abnormal 0.398345. These additional metrics use different score processing and are not a controlled head-to-head comparison.

## Deliverables
- Data preprocessing and EDA scripts
- Two completed training and evaluation experiments
- STG-NF checkpoints (local, excluded from Git); Isolation Forest scores and training script (no serialized estimator confirmed)
- results/evaluation/poselift_two_model_comparison.csv
- Classification and statistical evaluation CSVs
- 16 graphs included in the Word report (source filenames skip 10)
- reports/PoseLift_Final_ML_Report_MN.docx

## Limitations
- Test EER thresholds are descriptive only; independent validation is incomplete.
- Preprocessing differs between models; statistical significance of their difference is unknown.
- Synthetic Isolation Forest results are separate from the PoseLift benchmark.
- Offline academic research only; not validated for operational deployment.
- Dataset redistribution rights require separate verification; do not publish raw dataset or individual scores.

## Sources
- https://github.com/TeCSAR-UNCC/PoseLift
- https://arxiv.org/abs/2501.06591
