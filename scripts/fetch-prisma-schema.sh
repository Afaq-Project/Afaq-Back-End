#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
# Pinned to exact 40-char commit SHA of Afaq-Project/Afaq-Prisma-Clients tag ts-v1.0.0
PRISMA_SCHEMA_REF="${PRISMA_SCHEMA_REF:-1a20b57d14d11368083e370b1fad6d1d3b9b7f0f}"
PRISMA_SCHEMA_SHA256="${PRISMA_SCHEMA_SHA256:-b9036b61f451e706329238863015e589a2f9c6970a2ce2566f3df8ba603ad76b}"

TMP_DIR=""
cleanup() {
  if [ -n "${TMP_DIR:-}" ] && [ -d "$TMP_DIR" ]; then
    rm -rf "$TMP_DIR"
  fi
}
trap cleanup EXIT

compute_sha256() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print $1}'
  else
    echo "Error: neither sha256sum nor shasum is available to verify Prisma schema checksum." >&2
    exit 1
  fi
}

if [ -n "${PRISMA_SCHEMA_PATH:-}" ]; then
  if [ ! -f "$PRISMA_SCHEMA_PATH" ]; then
    echo "Error: PRISMA_SCHEMA_PATH does not exist: $PRISMA_SCHEMA_PATH" >&2
    exit 1
  fi
  # Copy into repo root temp dir so Prisma resolves node_modules/@prisma/client from this repo
  TMP_DIR="$(mktemp -d "$REPO_ROOT/.prisma-schema.XXXXXX")"
  TMP_SCHEMA="$TMP_DIR/schema.prisma"
  cp "$PRISMA_SCHEMA_PATH" "$TMP_SCHEMA"
  SCHEMA_FILE="$TMP_SCHEMA"
  echo "Using local Prisma schema: $PRISMA_SCHEMA_PATH"
else
  if ! [[ "$PRISMA_SCHEMA_REF" =~ ^[0-9a-f]{40}$ ]]; then
    echo "Error: PRISMA_SCHEMA_REF must be a 40-character lowercase hexadecimal commit SHA, got: $PRISMA_SCHEMA_REF" >&2
    exit 1
  fi
  if ! [[ "$PRISMA_SCHEMA_SHA256" =~ ^[0-9a-f]{64}$ ]]; then
    echo "Error: PRISMA_SCHEMA_SHA256 must be a 64-character lowercase hexadecimal SHA-256 digest." >&2
    exit 1
  fi

  SCHEMA_URL="https://raw.githubusercontent.com/Afaq-Project/Afaq-Prisma-Clients/${PRISMA_SCHEMA_REF}/prisma/schema.prisma"
  TMP_DIR="$(mktemp -d "$REPO_ROOT/.prisma-schema.XXXXXX")"
  TMP_SCHEMA="$TMP_DIR/schema.prisma"
  echo "Fetching Prisma schema from $SCHEMA_URL ..."
  curl -fsSL "$SCHEMA_URL" -o "$TMP_SCHEMA"

  ACTUAL_SHA256="$(compute_sha256 "$TMP_SCHEMA")"
  if [ "$ACTUAL_SHA256" != "$PRISMA_SCHEMA_SHA256" ]; then
    echo "Error: Prisma schema SHA-256 checksum mismatch!" >&2
    echo "  Expected: $PRISMA_SCHEMA_SHA256" >&2
    echo "  Actual:   $ACTUAL_SHA256" >&2
    exit 1
  fi
  echo "Verified Prisma schema SHA-256 checksum ($ACTUAL_SHA256)."
  SCHEMA_FILE="$TMP_SCHEMA"
fi

echo "Generating Prisma Client from $SCHEMA_FILE ..."
if command -v pnpm >/dev/null 2>&1; then
  pnpm exec prisma generate --schema "$SCHEMA_FILE"
else
  "$REPO_ROOT/node_modules/.bin/prisma" generate --schema "$SCHEMA_FILE"
fi
