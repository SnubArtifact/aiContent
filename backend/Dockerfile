# Multi-stage build for the NestJS backend.
# Render's default Node runtime has no FFmpeg, so we ship our own image.

# ─── Stage 1: build ──────────────────────────────────────────────────────────
FROM node:20-bookworm-slim AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY tsconfig*.json nest-cli.json ./
COPY src ./src
RUN npm run build

# Drop devDependencies after the build is done so the final layer is smaller.
RUN npm prune --omit=dev

# ─── Stage 2: runtime ────────────────────────────────────────────────────────
FROM node:20-bookworm-slim AS runtime
WORKDIR /app

# FFmpeg is required by fluent-ffmpeg for the rendering pipeline.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
 && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV PORT=3001
# Render's "Secret Files" feature mounts files at /etc/secrets/<name>.
# The Sheets + Veo services read this path for the service account JSON.
ENV GOOGLE_SHEETS_CREDENTIALS_PATH=/etc/secrets/google-credentials.json
ENV GOOGLE_CLOUD_CREDENTIALS_PATH=/etc/secrets/google-credentials.json

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./package.json

EXPOSE 3001
CMD ["node", "dist/main"]
