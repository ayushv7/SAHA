# School-server image: builds the PWA, then serves it and the API from one FastAPI process.

FROM node:22-slim AS web
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
RUN npm ci --ignore-scripts
COPY packages/shared packages/shared
# The landing page's caption demo bundles the sample lecture script.
COPY fixtures fixtures
COPY apps/web apps/web
RUN npm run build -w @saha/web

FROM python:3.14-slim
COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1
WORKDIR /app/apps/server
COPY apps/server/pyproject.toml apps/server/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY apps/server/src src
RUN uv sync --frozen --no-dev
COPY fixtures /app/fixtures
COPY --from=web /repo/apps/web/dist /app/web
ENV PATH="/app/apps/server/.venv/bin:$PATH" \
    WEB_DIST=/app/web \
    FIXTURES_DIR=/app/fixtures \
    DATA_DIR=/data
VOLUME /data
EXPOSE 8000
CMD ["saha-server"]
