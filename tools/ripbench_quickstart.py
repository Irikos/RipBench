#!/usr/bin/env python3
"""Score frame classification on the public RipBench validation annotations."""
import argparse
import io
import json
import math
from pathlib import Path, PurePosixPath
import tarfile

MANIFEST = "labels/classification/val.txt"


def load_labels(archive):
    labels = {}
    with tarfile.open(archive, "r:gz") as tar:
        member = tar.getmember(MANIFEST)
        if not member.isfile() or member.size > 20 * 1024 * 1024:
            raise ValueError("unexpected validation manifest in the archive")
        with io.TextIOWrapper(tar.extractfile(member), encoding="utf-8") as rows:
            for lineno, line in enumerate(rows, 1):
                if not line.strip():
                    continue
                try:
                    path, label = line.rsplit(maxsplit=1)
                    frame = PurePosixPath(path).name
                    if label not in ("0", "1") or not frame or frame in labels:
                        raise ValueError
                    labels[frame] = int(label)
                except ValueError as exc:
                    raise ValueError(f"invalid or duplicate label at manifest row {lineno}") from exc
    if not labels:
        raise ValueError("the validation manifest has no labels")
    return labels


def distinct_keys(pairs):
    out = {}
    for key, value in pairs:
        if key in out:
            raise ValueError(f"duplicate prediction key: {key}")
        out[key] = value
    return out


def load_predictions(filename, labels):
    scores = json.loads(filename.read_text(encoding="utf-8"), object_pairs_hook=distinct_keys)
    if not isinstance(scores, dict):
        raise ValueError("predictions must be a JSON object mapping image basenames to scores")
    missing, extra = set(labels) - scores.keys(), scores.keys() - set(labels)
    if missing or extra:
        raise ValueError(f"prediction keys do not match validation frames ({len(missing)} missing, {len(extra)} extra)")
    for frame, score in scores.items():
        if isinstance(score, bool) or not isinstance(score, (int, float)) or not 0 <= score <= 1:
            raise ValueError(f"score for {frame} must be a number in [0, 1]")
    return scores


def metrics(labels, scores, threshold):
    tp = fp = fn = tn = 0
    for frame, actual in labels.items():
        guess = scores[frame] >= threshold
        if actual and guess:
            tp += 1
        elif guess:
            fp += 1
        elif actual:
            fn += 1
        else:
            tn += 1

    def ratio(a, b):
        return a / b if b else 0.0

    return {
        "Precision": ratio(tp, tp + fp),
        "Recall": ratio(tp, tp + fn),
        "F2": ratio(5 * tp, 5 * tp + 4 * fn + fp),
        "Accuracy": ratio(tp + tn, tp + fp + fn + tn),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="classification.tar.gz from Hugging Face")
    parser.add_argument("--predictions", type=Path, help="JSON mapping validation image basenames to P(rip)")
    parser.add_argument("--threshold", type=float, default=0.5, help="decision threshold (default: 0.5)")
    args = parser.parse_args()
    if not math.isfinite(args.threshold) or not 0 <= args.threshold <= 1:
        parser.error("--threshold must be between 0 and 1")
    try:
        labels = load_labels(args.archive)
        if args.predictions:
            scores = load_predictions(args.predictions, labels)
        else:
            scores = dict.fromkeys(labels, 1.0)
    except (OSError, tarfile.TarError, KeyError, ValueError) as exc:
        parser.exit(2, f"Quickstart could not run: {exc}\n")

    print("RipBench public validation | frame classification")
    print("Predictions: " + ("your model" if args.predictions else "always positive (sanity check only)"))
    print(f"Threshold: {args.threshold:g}")
    for label, value in metrics(labels, scores, args.threshold).items():
        print(f"{label}: {value:.6f}")


if __name__ == "__main__":
    main()
