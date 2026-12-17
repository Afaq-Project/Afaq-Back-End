#!/bin/sh
set -e

# ============================================
# Docker Entrypoint Script
# - Runs strictly as non-root user (nestjs) from PID 1
# - Runtime directories (/app/logs, /app/uploads) are pre-created
#   with nestjs:nodejs ownership during image build
# Note: Database migrations and seeding are owned by Afaq-Database-service.
# ============================================

LOGS_DIR="/app/logs"
UPLOADS_DIR="/app/uploads"

mkdir -p "$LOGS_DIR" "$UPLOADS_DIR" 2>/dev/null || true

exec "$@"
