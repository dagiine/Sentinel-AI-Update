from pathlib import Path
from collections import Counter
import hashlib
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "dataset" / "Json_files" / "data" / "PoseLift"
RESULTS = ROOT / "results"

train = sorted((DATA / "pose" / "train").glob("*.json"))
test = sorted((DATA / "pose" / "test").glob("*.json"))

def video_id(path):
    return path.stem.replace(
        "_alphapose_tracked_person", ""
    )

def file_hash(path):
    return hashlib.sha256(
        path.read_bytes()
    ).hexdigest()

train_ids = {video_id(p) for p in train}
test_ids = {video_id(p) for p in test}

train_hashes = {file_hash(p) for p in train}
test_hashes = {file_hash(p) for p in test}

id_overlap = train_ids & test_ids
hash_overlap = train_hashes & test_hashes

print("=" * 60)
print("POSELIFT TRAIN / TEST LEAKAGE AUDIT")
print("=" * 60)

print("Train files:", len(train))
print("Test files:", len(test))

print("\nVIDEO ID OVERLAP")
print("Overlapping video IDs:", len(id_overlap))
print(sorted(id_overlap))

print("\nEXACT CONTENT OVERLAP")
print("Overlapping SHA-256 hashes:", len(hash_overlap))

print("\nDUPLICATES WITHIN SPLITS")
print("Train duplicates:", len(train) - len(train_hashes))
print("Test duplicates:", len(test) - len(test_hashes))

train_prefixes = Counter(
    video_id(p).split("_")[0] for p in train
)

test_prefixes = Counter(
    video_id(p).split("_")[0] for p in test
)

distribution = pd.DataFrame({
    "train": train_prefixes,
    "test": test_prefixes
}).fillna(0).astype(int)

distribution.index.name = "filename_prefix"

print("\nFILENAME PREFIX DISTRIBUTION")
print(distribution.to_string())

summary = pd.DataFrame([
    ["Train files", len(train)],
    ["Test files", len(test)],
    ["Overlapping video IDs", len(id_overlap)],
    ["Overlapping hashes", len(hash_overlap)],
    ["Train duplicates", len(train) - len(train_hashes)],
    ["Test duplicates", len(test) - len(test_hashes)]
], columns=["metric", "value"])

RESULTS.mkdir(exist_ok=True)

summary.to_csv(
    RESULTS / "leakage_audit_summary.csv",
    index=False
)

distribution.to_csv(
    RESULTS / "split_prefix_distribution.csv"
)

print("\nResults saved successfully!")