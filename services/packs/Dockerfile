# The packs service as a container, for Cloud Run (or any container host).
# Build:  docker build -t packs .
# Run:    docker run --rm -p 8080:8080 --env-file .env packs

FROM python:3.12-slim

# uv installs the exact versions from uv.lock.
COPY --from=ghcr.io/astral-sh/uv:0.8 /uv /usr/local/bin/uv

WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1

# Dependencies first, so this layer is reused when only the code changes.
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project

COPY src ./src
RUN uv sync --locked --no-dev

# Do not run as root inside the container.
RUN useradd --create-home app
USER app

# Cloud Run tells the container which port to listen on through PORT.
ENV PORT=8080
EXPOSE 8080
CMD ["sh", "-c", "exec /app/.venv/bin/uvicorn packs.main:app --host 0.0.0.0 --port ${PORT}"]
