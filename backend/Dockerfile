FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app

# WeasyPrint (PDF) needs Pango; Pillow uses FriBiDi for Khmer kitchen tickets. Noto covers Khmer and Latin text.
RUN apt-get update && apt-get install -y --no-install-recommends libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 libfribidi0 fonts-noto-core \
  && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --uid 10001 rms
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .
RUN chown -R rms:rms /app
USER rms

EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health').status==200 else 1)"

# Migrations are additive and never drop tables; run them, then start the API.
CMD ["sh", "-c", "python -m alembic upgrade head && python -m scripts.seed && uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers"]
