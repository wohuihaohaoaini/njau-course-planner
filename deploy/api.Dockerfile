FROM ghcr.io/astral-sh/uv:0.8.14 AS uv
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/app/apps/api/.venv/bin:${PATH}"

RUN groupadd --system app && useradd --system --gid app --home /app app
WORKDIR /app

COPY --from=uv /uv /uvx /bin/
COPY apps/api/pyproject.toml apps/api/uv.lock /app/apps/api/
RUN cd /app/apps/api && uv sync --frozen --no-dev

COPY apps/api /app/apps/api
COPY data /app/data
RUN chown -R app:app /app

USER app
WORKDIR /app/apps/api
EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
