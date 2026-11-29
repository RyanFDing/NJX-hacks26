# GuardLine server. Build: docker build -t guardline .  Run: see README "Protect someone".
FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
WORKDIR /app
ARG GIT_SHA=unknown
ENV GIT_SHA=$GIT_SHA
# TRUST_PROXY is set in fly.toml, only where a proxy really sits in front.
ENV NODE_ENV=production PORT=8080 DB_PATH=/data/guardline.db
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY public ./public
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN mkdir -p /data && chown node:node /data && chmod +x /usr/local/bin/docker-entrypoint.sh
# Starts as root only to fix the volume's owner, then runs as `node` (see docker-entrypoint.sh).
EXPOSE 8080
# Fly.io and Azure use their own checks on /health (fly.toml, deploy-azure.sh); this one is for plain Docker.
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "dist/src/index.js"]
