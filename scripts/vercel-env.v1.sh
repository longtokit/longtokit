#!/usr/bin/env bash
# Push the server settings from .env to your Vercel project (production) without printing secrets.
# Usage: npx vercel login && npx vercel link && bash scripts/vercel-env.sh
set -euo pipefail
echo "DEPRECATED: this old script could push AGENT_PRIVATE_KEY (your main wallet). Use: bash scripts/vercel-env.sh"; exit 1
cd "$(dirname "$0")/.."
get() { grep -E "^$1=" .env 2>/dev/null | head -1 | cut -d= -f2- | sed -E 's/[[:space:]]+#.*$//; s/^["'"'"']//; s/["'"'"']$//' ; }
push() {
  local name="$1" value="$2"
  [ -z "$value" ] && { echo "skip  $name (empty)"; return; }
  npx vercel env rm "$name" production -y >/dev/null 2>&1 || true
  printf '%s' "$value" | npx vercel env add "$name" production >/dev/null && echo "set   $name"
}
for k in COINGECKO_API_KEY COINGECKO_PLAN X402_PAY_TO X402_NETWORK SEPOLIA_RPC_URL NEXT_PUBLIC_SEPOLIA_RPC_URL RUG_GUARD FREE_API_LIMIT_PER_MIN; do
  push "$k" "$(get "$k")"
done
# the in-process x402 facilitator pays gas for USDC settlement: prefer a dedicated low-balance key
fk="$(get FACILITATOR_PRIVATE_KEY)"; [ -z "$fk" ] && { fk="$(get AGENT_PRIVATE_KEY)"; echo "note  using AGENT_PRIVATE_KEY as FACILITATOR_PRIVATE_KEY (better: a separate wallet with ~0.05 Sepolia ETH)"; }
push FACILITATOR_PRIVATE_KEY "$fk"
echo "done. Now run: npx vercel --prod"
