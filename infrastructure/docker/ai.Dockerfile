FROM python:3.13-slim-trixie AS wheels
COPY services/ai-service/requirements-v2.txt .
RUN pip install --no-cache-dir --only-binary=:all: --target=/deps -r requirements-v2.txt

FROM cgr.dev/chainguard/wolfi-base@sha256:08fde33c72c0d405d41a7176291e445d12572ce9adc8fe494aa0be6e92f826a5
RUN apk upgrade --no-cache && apk add --no-cache python-3.13 libgomp libstdc++
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/deps AI_BIND=0.0.0.0 AI_MODEL_DIR=/models
COPY --from=wheels /deps /deps
COPY services/ai-service/download_models.py services/ai-service/inference.py services/ai-service/local_trace.py services/ai-service/rag.py services/ai-service/retriever.py ./
USER 65532:65532
RUN ["/usr/bin/python3.13","-c","import inference, psycopg, rag"]
EXPOSE 18764
ENTRYPOINT ["/usr/bin/python3.13"]
CMD ["rag.py"]
