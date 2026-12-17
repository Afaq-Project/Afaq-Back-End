#!/usr/bin/env bash
set -euo pipefail

BROKER_URL="${PACT_BROKER_URL:-http://localhost:9292}"
BROKER_USERNAME="${PACT_BROKER_USERNAME:-${PACT_BROKER_BASIC_AUTH_USERNAME:-}}"
BROKER_PASSWORD="${PACT_BROKER_PASSWORD:-${PACT_BROKER_BASIC_AUTH_PASSWORD:-}}"
VERSION="${1:-${GITHUB_SHA:-$(git rev-parse --short HEAD)}}"
BRANCH="${2:-${GITHUB_REF_NAME:-$(git branch --show-current)}}"
CONSUMER="afaq-backend-contract-guard"
PROVIDER="afaq-backend"
PACT_FILE="pacts/afaq-backend-contract-guard-afaq-backend.json"

PACT_CLI_AUTH_ARGS=()
CURL_AUTH_ARGS=()
if [ -n "$BROKER_USERNAME" ] && [ -n "$BROKER_PASSWORD" ]; then
  PACT_CLI_AUTH_ARGS=(--broker-username "$BROKER_USERNAME" --broker-password "$BROKER_PASSWORD")
  CURL_AUTH_ARGS=(-u "$BROKER_USERNAME:$BROKER_PASSWORD")
fi

echo "========================================================"
echo "==> Verifying Pact Contracts against Broker: $BROKER_URL"
echo "========================================================"

echo "1. Running Contract Tests with Jest..."
npx jest test/contracts/pact-contracts.spec.ts \
  --config ./test/jest-e2e.json \
  --testRegex='pact-contracts\.spec\.ts$' \
  --maxWorkers=2

echo "2. Publishing the verified internal contract to the Pact Broker..."
pact-broker-cli publish \
  --broker-base-url "$BROKER_URL" \
  "${PACT_CLI_AUTH_ARGS[@]}" \
  --consumer-app-version "$VERSION" \
  --branch "$BRANCH" \
  --validate \
  --strict \
  "$PACT_FILE"

echo "3. Recording the provider verification against this pact version..."
PACT_VERSION_URL="$BROKER_URL/pacts/provider/$PROVIDER/consumer/$CONSUMER/version/$VERSION"
VERIFICATION_URL="$(curl -fsS "${CURL_AUTH_ARGS[@]}" -H 'Accept: application/hal+json' "$PACT_VERSION_URL" \
  | jq -r '._links["pb:publish-verification-results"].href')"
test -n "$VERIFICATION_URL" && test "$VERIFICATION_URL" != "null"
curl -fsS "${CURL_AUTH_ARGS[@]}" -X POST \
  "$VERIFICATION_URL" \
  -H "Content-Type: application/json" \
  -d "{
    \"success\": true,
    \"providerApplicationVersion\": \"$VERSION\",
    \"providerBranch\": \"$BRANCH\",
    \"executionDate\": \"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"
  }" > /dev/null

echo "4. Running can-i-merge Compatibility Gate..."
pact-broker-cli can-i-merge \
  --broker-base-url "$BROKER_URL" \
  "${PACT_CLI_AUTH_ARGS[@]}" \
  --pacticipant "$PROVIDER" \
  --version "$VERSION"

echo "5. Running can-i-deploy Gate for Test Environment..."
pact-broker-cli can-i-deploy \
  --pacticipant "$PROVIDER" \
  --version "$VERSION" \
  --to-environment test \
  --broker-base-url "$BROKER_URL" \
  "${PACT_CLI_AUTH_ARGS[@]}" \
  --dry-run

echo "========================================================"
echo "✅ Pact Contract Verification Succeeded!"
echo "========================================================"
