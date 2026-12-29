# syntax=docker/dockerfile:1

FROM node:22-slim AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/contracts/package.json packages/contracts/
COPY apps/api/package.json apps/api/

RUN npm ci --workspace=@voxa/contracts --workspace=@voxa/api --include-workspace-root

COPY packages/contracts packages/contracts
COPY apps/api apps/api

RUN npm run build:contracts && npm run build:api
RUN npm prune --omit=dev

FROM node:22-slim AS runner
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends curl ca-certificates \
  && curl -fsSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux -o /usr/local/bin/yt-dlp \
  && chmod a+rx /usr/local/bin/yt-dlp \
  && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/contracts/package.json ./packages/contracts/package.json
COPY --from=builder /app/packages/contracts/dist ./packages/contracts/dist
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder /app/apps/api/dist ./apps/api/dist

RUN mkdir -p /app/apps/api/storage/uploads /app/apps/api/storage/music-cache /app/apps/api/storage/soundpad \
  && chown -R node:node /app/apps/api/storage

USER node
WORKDIR /app/apps/api

ENV HOST=0.0.0.0
ENV PORT=3101
ENV MUSIC_YTDLP_PATH=/usr/local/bin/yt-dlp

EXPOSE 3101

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=5 \
  CMD curl -fsS http://127.0.0.1:3101/api/v1/health || exit 1

CMD ["node", "dist/main.js"]