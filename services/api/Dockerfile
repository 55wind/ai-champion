FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY pyproject.toml ./
COPY brainpartner ./brainpartner
RUN pip install . && useradd --create-home app
USER app
ENV PORT=8080 BP_RUNTIME=gcp BP_AUTH_MODE=firebase BP_LLM_PROVIDER=gemini
# BP_ROLE=api | worker
CMD exec uvicorn brainpartner.app:app --host 0.0.0.0 --port ${PORT} --workers 1 --timeout-keep-alive 620
