# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Build stage — install deps and produce the production build (dist/).
# ---------------------------------------------------------------------------
FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---------------------------------------------------------------------------
# Runtime stage — run the built Worker + Durable Objects via workerd (Wrangler).
# NOTE: Durable Objects are a Cloudflare runtime feature. This image runs a
# SINGLE local instance of the Cloudflare runtime (workerd) — good for
# self-hosting/on-prem, but it does NOT scale horizontally. For managed,
# multi-region production use `wrangler deploy` to Cloudflare instead.
# ---------------------------------------------------------------------------
FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    WRANGLER_SEND_METRICS=false \
    CI=true

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./package.json

EXPOSE 8787

# Serves the built app (frontend + Worker + local Durable Objects) on 0.0.0.0.
CMD ["npx", "wrangler", "dev", \
     "--config", "dist/nectus_planning_poker/wrangler.json", \
     "--ip", "0.0.0.0", "--port", "8787"]
