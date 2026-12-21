FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 RGD_VISUAL_LAB_BUILD=1 NEXT_PUBLIC_RGD_VISUAL_LAB=1
COPY apps/web/package*.json ./
RUN npm install --no-audit --no-fund
COPY apps/web/ ./
COPY visual-owner/ ./lab/owner/
RUN npm run typecheck && npm run build
ENV NODE_ENV=production HOME=/tmp
USER node
EXPOSE 3000
CMD ["node","lab/visual-simulation-server.mjs"]
