"""Explicit setup only. Pin published weights and tokenizer Git blobs."""
import hashlib
import os
from pathlib import Path
from urllib.request import urlopen
from shutil import copyfileobj

MODELS = {
    "smol": ("HuggingFaceTB/SmolLM2-135M-Instruct", "12fd25f77366fa6b3b4b768ec3050bf629380bac",
             "a7c33f9ef85d06734cc9d1f943f7e2ba57c77e769df727f4d3e217d9f672b0cc",
             "f922b1797f0c88e71addc8393787831f2477a4bd"),
    "mini": ("Xenova/all-MiniLM-L6-v2", "751bff37182d3f1213fa05d7196b954e230abad9",
             "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1",
             "c17ed520ed8438736732a54957a69306b8822215"),
}
DIRECTORY = Path(os.getenv("AI_MODEL_DIR", ".local/ai-v2/models"))

def digest(path):
    if ".json" in path.suffixes:
        return hashlib.sha1(f"blob {path.stat().st_size}\0".encode() + path.read_bytes()).hexdigest()
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()

def install():
    DIRECTORY.mkdir(parents=True, exist_ok=True)
    for key, (repo, rev, weights, tokens) in MODELS.items():
        for name, ext, expected in [("tokenizer.json", ".json", tokens),
                                    ("onnx/model_int8.onnx", ".onnx", weights)]:
            dest = DIRECTORY / (key + ext)
            if dest.exists() and digest(dest) == expected:
                continue
            tmp = dest.with_suffix(ext + ".part")
            print("Downloading", repo, name, flush=True)
            with urlopen(f"https://huggingface.co/{repo}/resolve/{rev}/{name}", timeout=120) as src:
                with tmp.open("wb") as out:
                    copyfileobj(src, out, 1024 * 1024)
            if digest(tmp) != expected:
                raise ValueError(f"Checksum mismatch for {dest.name}")
            tmp.replace(dest)

if __name__ == "__main__":
    install()
