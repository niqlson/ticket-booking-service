# syntax=docker/dockerfile:1
# The app image (docs/lab-4/spec.md, Design: Image). Built by the `docker` CI job and by `deploy`,
# which passes GIT_SHA=<commit>; GET /version reports it.

FROM node:24-slim AS base
# Prisma's migration engine needs OpenSSL (TLS to the staging database); the slim image has none.
RUN apt-get update -y \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

FROM base AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
# The workspace package: npm ci needs its package.json to build the lockfile's tree.
COPY packages/booking-core/package.json ./packages/booking-core/package.json
# Before npm ci: its postinstall runs `prisma generate`, which picks the import extension of the
# generated client (.js, not .ts) from tsconfig.json.
COPY tsconfig.json tsconfig.build.json ./
# The prepare script needs git to install the hooks; there is none here, and it says so and goes on.
RUN npm ci
COPY packages/booking-core ./packages/booking-core
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM base AS runtime
ENV NODE_ENV=production \
    CHECKPOINT_DISABLE=1 \
    PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
# booking-core is linked into node_modules; only its package.json and build are needed to run.
COPY --from=build --chown=node:node /app/packages/booking-core/package.json ./packages/booking-core/package.json
COPY --from=build --chown=node:node /app/packages/booking-core/dist ./packages/booking-core/dist
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/prisma.config.ts ./
ARG GIT_SHA=unknown
ENV GIT_SHA=$GIT_SHA
USER node
EXPOSE 3000
# Schema migrations, data migrations, the app, then indexes in the background (src/start.ts).
CMD ["node", "dist/start.js"]
