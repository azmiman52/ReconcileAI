# Local scan drafts

The optional Python command accepts a single synthetic PNG or JPEG and writes a new `reconcile-scan-v1` JSON draft. Use Python 3.12, Pillow 12.2.0 and the Tesseract CLI with English data. Alternatively run these commands from the repository root with Docker and a dedicated writable `scratch` directory containing only a synthetic `page.png`.

```sh
docker build -t rai-ocr:synthetic tools/ocr
docker run --rm --network none --memory 384m --cpus 1 --read-only --tmpfs /tmp:rw,nosuid,size=64m --entrypoint python rai-ocr:synthetic -B test_scan.py -v
docker run --rm --network none --memory 384m --cpus 1 --read-only --tmpfs /tmp:rw,nosuid,size=64m -v "./scratch:/data" rai-ocr:synthetic /data/page.png /data/draft.json --page 1
```

For a native run use `python tools/ocr/scan.py scratch/page.png scratch/draft.json --page 1`. Each file must be at most 5 MiB and each side at most 4096 pixels. Use simple, single-block rows. Table reconstruction, handwriting and PDFs are outside this command's scope. A clean exit does not establish recognition accuracy.

In **Review a scanned page**, load the draft and compare every row against the original. Correct errors, confirm the draft and attach it. Submission is a separate action. The command cannot submit imports, send data or overwrite an existing output file.

On 21 December 2026 the three tests passed on Docker Desktop in a network-disabled Linux container. Real Tesseract retained the six synthetic digits. The other checks covered output collision, invalid page numbers, dimensions, size limits and blank or excessive OCR output. Native Tesseract on Windows and macOS remains unverified.
