# -------- build --------
FROM node:22-alpine AS build
WORKDIR /app

# Pinned to exact 40-char commit SHA of Afaq-Project/Afaq-Prisma-Clients tag ts-v1.0.0
ARG PRISMA_SCHEMA_REF=1a20b57d14d11368083e370b1fad6d1d3b9b7f0f
ARG PRISMA_SCHEMA_SHA256=b9036b61f451e706329238863015e589a2f9c6970a2ce2566f3df8ba603ad76b
ENV PRISMA_SCHEMA_REF=${PRISMA_SCHEMA_REF}
ENV PRISMA_SCHEMA_SHA256=${PRISMA_SCHEMA_SHA256}

RUN apk add --no-cache openssl libc6-compat curl bash
RUN corepack enable && corepack prepare pnpm@11.22.0 --activate

ENV PNPM_IGNORE_SCRIPTS=true

# Install deps (copy .npmrc if you have one; pnpm uses pnpm-lock.yaml)
COPY package.json pnpm-lock.yaml ./
# COPY .npmrc .npmrc   # uncomment if you have custom npm registry config
RUN pnpm install --frozen-lockfile --ignore-scripts

# Fetch canonical Prisma schema from pinned commit SHA, verify SHA-256 checksum, and generate client
ENV PRISMA_SKIP_POSTINSTALL_GENERATE=1
COPY scripts/fetch-prisma-schema.sh ./scripts/fetch-prisma-schema.sh
RUN bash scripts/fetch-prisma-schema.sh

# Build NestJS
COPY . .
RUN pnpm exec nest build

# -------- runtime --------
FROM node:22-alpine AS prod
WORKDIR /app
ENV NODE_ENV=production

# Install runtime dependencies + tini (runs strictly as non-root nestjs from PID 1)
# Note: corepack is NOT needed in runtime (we only run node, not pnpm)
RUN apk add --no-cache openssl libc6-compat tini \
  && addgroup -g 1001 -S nodejs \
  && adduser -S nestjs -u 1001 -G nodejs \
  && rm -rf /var/cache/apk/* /tmp/*

# Copy prod node_modules (already includes Prisma client)
COPY --from=build --chown=nestjs:nodejs /app/node_modules ./node_modules

COPY --from=build --chown=nestjs:nodejs /app/dist ./dist
COPY --chown=nestjs:nodejs package.json ./

# Pre-create runtime directories with non-root ownership during image build
RUN mkdir -p /app/logs /app/uploads \
  && chown -R nestjs:nodejs /app/logs /app/uploads \
  && chmod 755 /app/logs /app/uploads

# Copy entrypoint script
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/

ENV PORT=3000
EXPOSE ${PORT}

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/api/v1/health || exit 1

STOPSIGNAL SIGTERM

USER nestjs

ENTRYPOINT ["/sbin/tini", "--", "/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "dist/main.js"]
