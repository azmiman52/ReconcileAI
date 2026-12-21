"""Offline synthetic tests. Requires Pillow and Tesseract with English data."""
from pathlib import Path
import json
import tempfile
import unittest
from unittest.mock import patch

from PIL import Image, ImageDraw, ImageFont

from scan import LIMIT, draft, write


class ScanTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.source = Path(directory.name) / "page.png"
        self.target = self.source.with_suffix(".json")
        image = Image.new("L", (960, 200), 255)
        ImageDraw.Draw(image).text((40, 50), "Payment 123456", fill=0,
                                   font=ImageFont.load_default(size=64))
        image.save(self.source)

    def test_tesseract(self):
        write(self.source, self.target, 2)
        data = json.loads(self.target.read_bytes())
        self.assertEqual(data["format"], "reconcile-scan-v1")
        self.assertEqual(data["page"], 2)
        self.assertIn("123456", " ".join(data["lines"]))
        with self.assertRaises(ValueError):
            write(self.source, self.target, 2)

    @patch("scan.subprocess.run")
    def test_reject_before_ocr(self, run):
        for page in [0, 10000]:
            with self.assertRaises(ValueError):
                draft(self.source, page)
        Image.new("L", (4097, 1)).save(self.source)
        with self.assertRaises(ValueError):
            draft(self.source, 1)
        self.source.write_bytes(b"x" * (LIMIT + 1))
        with self.assertRaises(ValueError):
            draft(self.source, 1)
        run.assert_not_called()

    @patch("scan.subprocess.run")
    def test_reject_blank_and_overflow(self, run):
        for invalid in (b" \n", b"text\n"*10002, b"x"*(LIMIT + 1)):
            run.return_value.stdout = invalid
            with self.assertRaises(ValueError):
                write(self.source, self.target, 1)
        self.assertFalse(self.target.exists())


if __name__ == "__main__":
    unittest.main()
