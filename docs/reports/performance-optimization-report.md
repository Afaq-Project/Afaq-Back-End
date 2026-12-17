# Performance Optimization Report (P0–P2)

**Branch:** `fix/performance-bottlenecks`  
**Scope:** P0–P2 performance bottleneck remediation, external AI DB index DDL, Redis memory policy, and measured verification results.

---

## 1. Implemented Changes

### 1.1 Native `bcrypt` Replacement (Event-Loop Offloading)
- **Files:** `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `src/modules/auth/auth.service.ts`, `src/modules/auth/invitations.service.ts`, `prisma/seed.ts`
- Replaced pure-JS `bcryptjs` (`^3.0.3`) with native C++ `bcrypt` (`^6.0.0`) and `@types/bcrypt` (`^6.0.0`), and enabled `bcrypt: true` in `pnpm-workspace.yaml` `allowBuilds`.
- Offloads password hashing and verification from the Node.js main event loop to libuv worker threads.

### 1.2 Auth Guard Deduplication & Redis Pipelining
- **Files:** `src/modules/auth/guards/jwt-auth.guard.ts`, `src/modules/auth/auth.service.ts`, and 20 controllers (`profile/*`, `notifications`, `drafts/*`, `ai-assistant/*`, `invitations.controller.ts`)
- Removed redundant controller-level `@UseGuards(JwtAuthGuard)` decorators where global `AuthGuard` already enforces authentication.
- Removed the duplicate `bl_<token>` Redis `GET` check from `JwtAuthGuard.canActivate`.
- Pipelined `EXISTS bl_<token>` and `GET tv:<userId>` in `AuthService.validateUser`, failing closed on pipeline errors (`results` null or error tuple) or `Number.isNaN(currentVersion)`.
- Replaced `KEYS rt:${userId}:*` with `SMEMBERS rt:user:${userId}` + pipelined `DEL` in `AuthService.revokeAllUserRefreshTokens`.

### 1.3 Health Check Throttling Exemption
- **File:** `src/modules/health/health.controller.ts`
- Added `@SkipThrottle()` to `HealthController` so liveness/readiness probes do not incur rate-limiter Redis operations or throttling overhead.

### 1.4 Redis Configuration (`volatile-lru`)
- **File:** `docker-compose.yml`
- Configured the `redis:7-alpine` service command with:
  `redis-server --maxmemory 256mb --maxmemory-policy volatile-lru`
- Caps Redis memory at `256mb` and restricts eviction to keys with an explicit TTL (`opp:*`, `profile:me:*`, `settings:*`), avoiding eviction of non-expiring auth/session keys.

### 1.5 External AI Database Indexes (`prisma/ai-indexes.sql`)
- **Files:** `prisma/ai-schema.prisma`, `prisma/ai-indexes.sql`
- Added matching `@@index` declarations in `prisma/ai-schema.prisma` and standalone idempotent DDL in `prisma/ai-indexes.sql` (not managed by `prisma migrate`, as the `cleaned_opportunities` and `match_scores` tables are owned by the external Python Core Service database):
  - **Extension:** `CREATE EXTENSION IF NOT EXISTS pg_trgm`
  - **`cleaned_opportunities` B-tree:** `(status, created_at DESC)`, `(deadline)`, `(country)`, `(opportunity_type)`, `(funding_type)`, `(is_remote)`, `(source_id)`
  - **`cleaned_opportunities` GIN (arrays):** `study_levels`, `fields_of_study`
  - **`cleaned_opportunities` `pg_trgm` GIN (text search):** `title gin_trgm_ops`, `description gin_trgm_ops`
  - **`match_scores` B-tree:** `(user_id, score_pct DESC)`, `(user_id, calculated_at DESC)`

### 1.6 Opportunities Query & Caching
- **Files:** `src/modules/opportunities/opportunities.repository.ts`, `src/modules/opportunities/opportunities.service.ts`
- Added `OpportunitiesRepository.findManyDataOnly` (skips the `COUNT(*)` query) and wired `OpportunitiesService.findTopTen` (`/opportunities/recent`) to use it.
- Added 45s (`45_000 ms`) fail-open caching via `CACHE_MANAGER`:
  - `opp:recent` for `findTopTen`
  - `opp:list:<sha1>` (SHA-1 of normalized query parameters, page, limit, sort, and selected fields) for paginated list queries
- Cache read/write errors are logged as warnings and fall back to the database.

### 1.7 Profile & System Settings Caching + Invalidation
- **Files:** `src/modules/profile/services/profile.service.ts`, `src/modules/profile/services/system-settings.service.ts`, `src/modules/profile/services/documents.service.ts`
- Added fail-open caching in `ProfileService` (`profile:me:${userId}`, TTL `120_000 ms` / 120s) and `SystemSettingsService` (`settings:num:${key}` and `settings:json:${key}`, TTL `60_000 ms` / 60s).
- Added cache invalidation (`cacheManager.del('profile:me:${userId}')`) on `ProfileService.updateProfile`, `ProfileService.recalculate`, `DocumentsService.upload`, and `DocumentsService.delete`.

---

## 2. Measured Verification Results

### 2.1 Build, Lint, and Test Suites
- `pnpm build`: 0 errors
- `pnpm lint`: 0 errors
- `pnpm test`: 54/54 suites, 498/498 tests passing
- E2E targeted suites (`test/app.e2e-spec.ts`, `test/auth.e2e-spec.ts`, `test/opportunities.e2e-spec.ts`): passing

### 2.2 Before vs. After Performance Benchmarks

| Metric | Before | After | Notes |
|---|---|---|---|
| `k6` sustained load | `250 RPS` ceiling (`500 RPS` saturated with `75` dropped, Node CPU `115.3%` avg) | **`500.0 RPS` sustained (`0.00%` error rate, `p50=4.25 ms`, `p95=32.52 ms`, Node CPU `32.38%` avg)** | 2x throughput with 0% errors |
| Concurrent 5x login -> `GET /health` | `1,078.1 ms` freeze | **`p50=2.53 ms`, `p95=10.00 ms`** | Isolated `max=393–573 ms` tail observed on default `UV_THREADPOOL_SIZE=4` |
| `GET /api/v1/profile/me` warm `p95` | `20.77 ms` | **`13.83 ms`** (`p50=6.32 ms`) | Cached `profile:me:${userId}` (120s TTL) |
| `EXPLAIN ANALYZE` (`afaq_ai_test` + `prisma/ai-indexes.sql`) | — | **`0.066–0.257 ms` index scans** | Verified on `cleaned_opportunities` and `match_scores` |
| Redis commands / request | `~7` | **`0`** (`/health`), **`4`** (`/opportunities/recent`), **`6`** (`/profile/me`) | Guard deduplication + pipelining + `@SkipThrottle()` |
