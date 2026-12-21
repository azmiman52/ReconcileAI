FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr-eng tesseract-ocr \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir Pillow==12.2.0
WORKDIR /app
COPY scan.py test_scan.py ./
USER 65534
ENTRYPOINT ["python", "-B", "scan.py"]
