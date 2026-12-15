"""Fetch versioned inference assets into the private local application directory."""

import argparse
import hashlib
import os
import subprocess
import tempfile
from pathlib import Path

MODELS = Path(os.environ.get("ASTRA_MODELS", Path.home() / ".cache/astra-lip-reader")).expanduser()
BASE = "https://huggingface.co/eschmechel/auto-avsr-lrs3-vsr-int8-onnx/resolve/main/"
ASSETS = {
    "face.tflite": (
        "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
        "b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f",
    ),
    "tokens.json": (
        BASE + "tokens.json",
        "97f0f20cfebadaf51f7cdb9e7a26835fa0fbd6a956701434e899a4f9934d979c",
    ),
    "lipread_ctc.int8.onnx": (
        BASE + "lipread_ctc.int8.onnx",
        "da02d72ee472eb3d7d50f7dd309bfe81973acb4cac8bb770dd86aa97872f195b",
    ),
}


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def verify(name):
    path = MODELS / name
    if not path.is_file() or digest(path) != ASSETS[name][1]:
        raise ValueError(f"Missing or invalid {name}. See scripts/assets.py --help.")


def fetch(research=False):
    MODELS.mkdir(exist_ok=True, parents=True)
    for name, (url, checksum) in ASSETS.items():
        if name != "face.tflite" and not research:
            continue
        dest = MODELS / name
        if dest.is_file() and digest(dest) == checksum:
            continue
        print(f"Downloading {name} …", flush=True)
        with tempfile.TemporaryDirectory(dir=MODELS) as tmp:
            path = Path(tmp) / name
            subprocess.run(["curl", "-fL", "--retry", "2", "-o", path, url], check=True)
            if digest(path) != checksum:
                raise ValueError(f"Checksum mismatch for {name}.")
            path.replace(dest)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Download the face detector and check its SHA-256.")
    parser.add_argument(
        "--research",
        action="store_true",
        help="Also get the Auto-AVSR weights and tokens for non-commercial research only. See the model card in README.md first.",
    )
    fetch(parser.parse_args().research)
