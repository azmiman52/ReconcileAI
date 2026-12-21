"""Generate one untrusted reconcile-scan-v1 draft locally. No upload or import."""
import argparse
import io
import json
from pathlib import Path
import subprocess

from PIL import Image, ImageOps

LIMIT = 5 * 1024 * 1024


def draft(image, page):
    if not 1 <= page <= 9999:
        raise ValueError("Page must be between 1 and 9999")
    if image.suffix.lower() not in {".jpg", ".jpeg", ".png"} or not image.is_file():
        raise ValueError("Use a PNG or JPEG file")
    with image.open("rb") as src:
        data = src.read(LIMIT + 1)
    if len(data) > LIMIT:
        raise ValueError("Image exceeds 5 MiB")
    with Image.open(io.BytesIO(data), formats=["JPEG", "PNG"]) as source:
        if max(source.size) > 4096 or getattr(source, "n_frames", 1) != 1:
            raise ValueError("Use one image up to 4096 pixels per side")
        # Decode before OCR and pass only pixels, never the input path or metadata.
        pixels = ImageOps.exif_transpose(source).convert("L")
        pixels.info.clear()
        buf = io.BytesIO()
        pixels.save(buf, "PNG")
    raw = subprocess.run(
        ["tesseract", "stdin", "stdout", "-l", "eng", "--psm", "6"],
        input=buf.getvalue(), capture_output=True, check=True, timeout=45,
    ).stdout
    if len(raw) > LIMIT:
        raise ValueError("OCR result exceeds 5 MiB")
    lines = [line.strip() for line in raw.decode("utf-8").splitlines() if line.strip()]
    if not 1 <= len(lines) <= 10001:
        raise ValueError("Expected 1 to 10001 nonblank lines")
    encoded = json.dumps({"format": "reconcile-scan-v1", "page": page, "lines": lines},
                         ensure_ascii=False).encode("utf-8")
    if len(encoded) > LIMIT:
        raise ValueError("Draft exceeds 5 MiB")
    return encoded


def write(image, output, page):
    if output.suffix.lower() != ".json" or output.exists():
        raise ValueError("Choose a new JSON output path")
    content = draft(image, page)
    with output.open("xb") as dest:
        dest.write(content)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--page", type=int, default=1)
    args = parser.parse_args()
    try:
        write(args.image, args.output, args.page)
    except (ValueError, OSError, Image.DecompressionBombError, subprocess.SubprocessError) as error:
        parser.exit(1, f"Draft failed. Check Tesseract, English data and input. {error}\n")
    print("Compare every digit and identifier against the original before attaching the draft.")
