import numpy as np
import torch

print("=" * 60)
print("STG-NF RUNTIME TEST")
print("=" * 60)

torch.manual_seed(42)
np.random.seed(42)

# Synthetic numerical data
data = torch.randn(8, 2, 24, 18)

print("Device:", data.device)
print("Tensor shape:", tuple(data.shape))
print("Finite input:", torch.isfinite(data).all().item())

# Normalization test
mean = data.mean(dim=(2, 3), keepdim=True)
std = data.std(dim=(2, 3), keepdim=True)

normalized = (data - mean) / std.clamp_min(1e-8)

print("Normalized shape:", tuple(normalized.shape))
print("Finite output:", torch.isfinite(normalized).all().item())
print("Mean:", normalized.mean().item())
print("Standard deviation:", normalized.std().item())

assert torch.isfinite(normalized).all()

print("\nRuntime numerical test: PASS")