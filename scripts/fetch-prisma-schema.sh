#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
PRISMA_SCHEMA_REF="${PRISMA_SCHEMA_REF:-ts-v1.0.0}"
SCHEMA_URL="https://raw.githubusercontent.com/Afaq-Project/Afaq-Prisma-Clients/${PRISMA_SCHEMA_REF}/prisma/schema.prisma"

TMP_SCHEMA=""
cleanup() {
  if [ -n "$TMP_SCHEMA" ] && [ -f "$TMP_SCHEMA" ]; then
    rm -f "$TMP_SCHEMA"
  fi
}
trap cleanup EXIT

if [ -n "${PRISMA_SCHEMA_PATH:-}" ]; then
  if [ ! -f "$PRISMA_SCHEMA_PATH" ]; then
    echo "Error: PRISMA_SCHEMA_PATH does not exist: $PRISMA_SCHEMA_PATH" >&2
    exit 1
  fi
  # Copy into repo root temp file so Prisma resolves node_modules/@prisma/client from this repo
  TMP_SCHEMA="$(mktemp "$REPO_ROOT/.prisma-schema.XXXXXX.prisma")"
  cp "$PRISMA_SCHEMA_PATH" "$TMP_SCHEMA"
  SCHEMA_FILE="$TMP_SCHEMA"
  echo "Using local Prisma schema: $PRISMA_SCHEMA_PATH"
else
  TMP_SCHEMA="$(mktemp "$REPO_ROOT/.prisma-schema.XXXXXX.prisma")"
  echo "Fetching Prisma schema from $SCHEMA_URL ..."
  curl -fsSL "$SCHEMA_URL" -o "$TMP_SCHEMA"
  SCHEMA_FILE="$TMP_SCHEMA"
fi

echo "Generating Prisma Client from $SCHEMA_FILE ..."
if command -v pnpm >/dev/null 2>&1; then
  pnpm exec prisma generate --schema "$SCHEMA_FILE"
else
  "$REPO_ROOT/node_modules/.bin/prisma" generate --schema "$SCHEMA_FILE"
fi
