from pathlib import Path
import json
import hashlib
from collections import Counter

ROOT = Path(__file__).resolve().parents[1]

DATA = ROOT / "dataset" / "Json_files" / "data" / "PoseLift"

train_files = sorted((DATA / "pose" / "train").glob("*.json"))
test_files = sorted((DATA / "pose" / "test").glob("*.json"))
label_files = sorted((DATA / "gt" / "test_frame_mask").glob("*.npy"))

print("=" * 60)
print("POSELIFT DATASET STRUCTURE")
print("=" * 60)

print("Train JSON files:", len(train_files))
print("Test JSON files:", len(test_files))
print("Total JSON files:", len(train_files) + len(test_files))
print("NPY label files:", len(label_files))

invalid_json = []
empty_json = []
hashes = []
total_records = 0
keypoint_lengths = Counter()

for split, paths in [
    ("train", train_files),
    ("test", test_files)
]:

    records = 0

    for path in paths:

        hashes.append(
            hashlib.sha256(path.read_bytes()).hexdigest()
        )

        try:
            data = json.loads(
                path.read_text(encoding="utf-8")
            )
        except Exception:
            invalid_json.append(path.name)
            continue

        if not isinstance(data, dict) or not data:
            empty_json.append(path.name)
            continue

        for person_data in data.values():

            if not isinstance(person_data, dict):
                continue

            for frame_data in person_data.values():

                if not isinstance(frame_data, dict):
                    continue

                records += 1

                points = frame_data.get("keypoints")

                if isinstance(points, list):
                    keypoint_lengths[len(points)] += 1

    total_records += records

    print(f"\n{split.upper()}")
    print("Person-frame records:", records)

print("\nQUALITY SUMMARY")

print("Invalid JSON files:", len(invalid_json))
print("Empty JSON files:", len(empty_json))
print("Exact duplicate JSON files:",
      len(hashes) - len(set(hashes)))

print("Total person-frame records:", total_records)

print("\nKEYPOINT LENGTH DISTRIBUTION")

for length, count in sorted(keypoint_lengths.items()):
    print(length, "values:", count, "records")

print("\nTEST LABEL MATCHING")

test_names = {
    p.stem.replace("_alphapose_tracked_person", "")
    for p in test_files
}

label_names = {p.stem for p in label_files}

print("Matched test files:",
      len(test_names & label_names))

print("Missing label files:",
      len(test_names - label_names))

print("Unmatched label files:",
      len(label_names - test_names))

print("\nAnalysis completed!")