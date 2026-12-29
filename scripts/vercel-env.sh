#!/usr/bin/env bash
# Push LongToKit's server settings to your Vercel project (production) WITHOUT printing any secret.
# Usage (on your Mac, in this folder):
#   npx vercel login            # once
#   npx vercel link             # once: create / pick the project
#   bash scripts/vercel-env.sh [https://<your-app>.vercel.app]
#
# Never pushed: AGENT_PRIVATE_KEY (your main wallet), CHAINLINK_AGENT_PRIVATE_KEY, SOLANA_AGENT_PRIVATE_KEY, CRE keys.
set -euo pipefail
cd "$(dirname "$0")/.."
SITE="${1:-}"

# Vercel CLI for the account in scripts/deploy/.env.deploy (VERCEL_TOKEN / VERCEL_SCOPE), else the signed-in account
vc() {
  local a=()
  [ -n "${VERCEL_TOKEN:-}" ] && a+=(--token "$VERCEL_TOKEN")
  [ -n "${VERCEL_SCOPE:-}" ] && a+=(--scope "$VERCEL_SCOPE")
  npx --yes vercel "$@" ${a[@]+"${a[@]}"}
}

# value from .env.local first, then .env (comments and quotes stripped)
get() {
  local v=""
  for f in .env.local .env; do
    [ -f "$f" ] || continue
    v="$(grep -E "^$1=" "$f" | head -1 | cut -d= -f2- | sed -E 's/[[:space:]]+#.*$//; s/^["'"'"']//; s/["'"'"']$//')" || true
    [ -n "$v" ] && break
  done
  printf '%s' "$v"
}
push() {
  local name="$1" value="$2"
  [ -z "$value" ] && { echo "skip  $name (empty)"; return; }
  vc env rm "$name" production -y >/dev/null 2>&1 || true
  printf '%s' "$value" | vc env add "$name" production >/dev/null && echo "set   $name"
}
# generate a secret once and keep it in .env.local (needed again later: cron calls, Telegram webhook)
secret() {
  local name="$1" v
  v="$(get "$name")"
  if [ -z "$v" ]; then
    v="$(openssl rand -hex 32)"
    printf '\n%s=%s\n' "$name" "$v" >> .env.local
    echo "new   $name (saved in .env.local)" >&2
  fi
  printf '%s' "$v"
}

vc whoami >/dev/null 2>&1 || { echo "Not logged in: run  npx vercel login  first."; exit 1; }
[ -f .vercel/project.json ] || { echo "Project not linked: run  npx vercel link  first."; exit 1; }

echo "== data + chain"
for k in COINMARKETCAP_API_KEY DATA_SOURCE ADMIN_WALLETS; do
  [ -n "$(get "$k")" ] && push "$k" "$(get "$k")"
done
for k in COINGECKO_API_KEY COINGECKO_PLAN SEPOLIA_RPC_URL NEXT_PUBLIC_SEPOLIA_RPC_URL RUG_GUARD FREE_API_LIMIT_PER_MIN SOLANA_RPC_URL HELIUS_API_KEY JUPITER_API_KEY; do
  push "$k" "$(get "$k")"
done

echo "== x402 payments"
# Solana: x402.org facilitator pays the fee on devnet, no server key needed
for k in X402_SOLANA_PAY_TO X402_SOLANA_NETWORK X402_SOLANA_FACILITATOR; do push "$k" "$(get "$k")"; done
# Agent API mainnet tiers (docs/agent-api): receiving wallets (public addresses) + CDP facilitator API key.
# The CDP key is an API secret (not a wallet key); a PEM secret must be on ONE line with \n escapes.
for k in X402_BASE_MAINNET_PAY_TO X402_SOLANA_MAINNET_PAY_TO CDP_API_KEY_ID CDP_API_KEY_SECRET X402_MAINNET_FACILITATOR X402_MAINNET_FACILITATOR_TOKEN; do
  [ -n "$(get "$k")" ] && push "$k" "$(get "$k")"
done
# EVM on Ethereum Sepolia settles in-process and needs a gas wallet. Only a DEDICATED low-balance key is accepted.
net="$(get X402_NETWORK)"; fk="$(get FACILITATOR_PRIVATE_KEY)"
if [ "$net" = "eip155:11155111" ] && [ -z "$fk" ]; then
  echo "skip  X402_PAY_TO / X402_NETWORK: EVM payments on Ethereum Sepolia need FACILITATOR_PRIVATE_KEY (a separate wallet with ~0.05 Sepolia ETH)."
  echo "      AGENT_PRIVATE_KEY is NOT used. Public site will accept USDC on Solana only."
else
  push X402_PAY_TO "$(get X402_PAY_TO)"
  push X402_NETWORK "$net"
  push FACILITATOR_PRIVATE_KEY "$fk"
fi

echo "== sign-in, alerts"
push SESSION_SECRET "$(secret SESSION_SECRET)"
push CRON_SECRET "$(secret CRON_SECRET)"
push TELEGRAM_BOT_TOKEN "$(get TELEGRAM_BOT_TOKEN)"
[ -n "$(get TELEGRAM_BOT_TOKEN)" ] && push TELEGRAM_WEBHOOK_SECRET "$(secret TELEGRAM_WEBHOOK_SECRET)"
[ -n "$SITE" ] && push NEXT_PUBLIC_SITE_URL "${SITE%/}"

echo "== challenges, radar batches, email"
for k in ARENA_SEASON ARENA_START ARENA_END ARENA_JUDGES CHALLENGE_JUDGES RUG_HUNTER_MIN_LIQ_USD DUEL_AGENT_SEATS RADAR_BATCH_HOURS RADAR_BATCH_SIZE RADAR_BATCH_NETWORKS RESEND_API_KEY EMAIL_FROM; do
  [ -n "$(get "$k")" ] && push "$k" "$(get "$k")"
done

echo "== storage"
# Redis already in .env (KV_REST_API_URL / KV_REST_API_TOKEN from Upstash or the Vercel integration)
for k in KV_REST_API_URL KV_REST_API_TOKEN; do [ -n "$(get "$k")" ] && push "$k" "$(get "$k")"; done
# Redis created directly on upstash.com (not via the Vercel integration): push its REST URL/token if they are in .env.local
for k in UPSTASH_REDIS_REST_URL UPSTASH_REDIS_REST_TOKEN; do [ -n "$(get "$k")" ] && push "$k" "$(get "$k")"; done
if vc env ls production 2>/dev/null | grep -qE "KV_REST_API_URL|UPSTASH_REDIS_REST_URL"; then
  echo "ok    Redis REST URL present (Upstash)"
else
  echo "todo  No Redis yet: Vercel dashboard → project → Storage → Upstash for Redis → Connect (free tier)."
  echo "      Without it, watchlists and Telegram links are lost when the server restarts."
fi
echo
echo "done. Deploy:  npx vercel --prod"
