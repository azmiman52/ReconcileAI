FROM python:3.11-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 AI_BIND=0.0.0.0 AI_MODEL_DIR=/models
COPY services/ai-service/requirements-v2.txt .
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && apt-get clean
RUN pip install --no-cache-dir -r requirements-v2.txt
COPY services/ai-service/*.py .
USER 10001:10001
EXPOSE 18764
CMD ["python","rag.py"]
