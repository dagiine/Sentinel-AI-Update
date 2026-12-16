import numpy as np
import torch

from args import init_parser, init_sub_args
from dataset import get_dataset_and_loader

args = init_parser().parse_args([
    "--dataset", "PoseLift",
    "--device", "cpu",
    "--num_workers", "0",
    "--batch_size", "16",
    "--num_transform", "1",
    "--seed", "42"
])

args, model_args = init_sub_args(args)

print("Loading PoseLift dataset...")

datasets, loaders = get_dataset_and_loader(
    args, [lambda x: x]
)

for split in ["train", "test"]:

    print("\nSplit:", split)
    print("Dataset samples:", len(datasets[split]))
    print("Total batches:", len(loaders[split]))

    batch = next(iter(loaders[split]))
    poses = torch.as_tensor(batch[0])

    print("Batch shape:", tuple(poses.shape))
    print("Data type:", poses.dtype)
    print("Finite values:", torch.isfinite(poses).all().item())

    assert torch.isfinite(poses).all()

print("\nActual loader test: PASS")
for split in ["train", "test"]:
    data = datasets[split].segs_data_np

    print("\nSplit:", split)
    print("Full dataset shape:", data.shape)
    print("NaN values:", np.isnan(data).sum())
    print("Infinity values:", np.isinf(data).sum())

    assert np.isfinite(data).all()

print("\nFull dataset validation: PASS")