---
title: Run it yourself
description: Run LongToKit locally, then deploy your own copy.
---

LongToKit is open source (MIT): https://github.com/longtokit/longtokit

## Run locally

```bash
git clone https://github.com/longtokit/longtokit.git
cd longtokit
npm install
cp .env.example .env.local
# in .env.local:
#   COINGECKO_API_KEY=CG-...     (and COINGECKO_PLAN=pro for a paid key)
npm run dev                       # http://localhost:3000
```

Only `COINGECKO_API_KEY` is needed. Without it the app still starts, with three synthetic sample tokens.

## Optional settings

| Variable | What it enables |
|---|---|
| `COINMARKETCAP_API_KEY` | backup market data when CoinGecko runs out of calls |
| `ADMIN_WALLETS` | Solana wallets that may open `/admin` and choose the data source |
| `SOLANA_RPC_URL` or `HELIUS_API_KEY` | faster, more reliable mint-account checks |
| `JUPITER_API_KEY` | safe swap quotes without the keyless rate limit |
| `X402_SOLANA_PAY_TO` | receive payments in USDC on Solana |
| `SESSION_SECRET` | sign-in on a public deploy |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Upstash Redis store: needed on serverless hosts |
| `TELEGRAM_BOT_TOKEN` | watchlist alerts |
| `CRON_SECRET` | protects the Rug Radar batch endpoint |
| `NEXT_PUBLIC_ROOT_DOMAIN` | host routing: landing, app, api and docs on one domain |

The full list, with comments, is in `.env.example`.

## Rug Radar batches

`GET /api/cron/batch` with `Authorization: Bearer $CRON_SECRET` builds the current batch. One call works for about 45 seconds and answers `done:false` while tokens are left, so call it again until `done:true`. The repo's GitHub Actions workflow `.github/workflows/radar-batch.yml` does this every 4 hours. Locally: `npm run batch`.

## Deploy

The repo includes `scripts/deploy/deploy.sh` for Vercel:

```bash
cp scripts/deploy/env.deploy.example scripts/deploy/.env.deploy   # VERCEL_TOKEN, project name, domain
bash scripts/deploy/deploy.sh all     # check → link → env → domains → deploy → verify
```

With `NEXT_PUBLIC_ROOT_DOMAIN=example.com`, one deployment serves four hosts:

| Host | Serves |
|---|---|
| `example.com` | the landing page |
| `app.example.com` | the app |
| `api.example.com` | the API for agents |
| `docs.example.com` | these docs |

Point each host at Vercel in your DNS (`A @ 76.76.21.21`, `CNAME app|api|docs|www cname.vercel-dns.com`).

## Tests

```bash
npm test          # risk model, CoinGecko parsing, batches, host routing…
npm run typecheck
npm run build
```
