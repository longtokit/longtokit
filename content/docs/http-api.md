---
title: HTTP API
description: Call LongToKit from any language. Free endpoints to try, paid endpoints for agents.
---

Base URL: `https://api.longtokit.xyz`. On this host the `/api` prefix is optional: `/risk/solana/<mint>` and `/api/risk/solana/<mint>` are the same call. CORS is open.

## Free endpoints

| Method | Path | Returns |
|---|---|---|
| GET | `/api/ui/analyze/{network}/{address}` | the full check, rate-limited (about 60 a minute per IP) |
| GET | `/api/radar/batch?network=solana` | the current [Rug Radar](doc:rug-radar) batch |
| GET | `/api/ui/radar?network=solana` | new and trending pools, scored |
| GET | `/api/catalog` | services, prices and `paymentOptions` |
| GET | `/.well-known/agent.json` | the agent card |
| GET | `/skill.md` | the agent skill file |

## Paid endpoints

| Method | Path | Price | Returns |
|---|---|---|---|
| GET | `/api/risk/{network}/{address}` | 0.01 USDC | `{ snapshot, risk: { verdict, score, flagNames } }` |
| GET | `/api/solana/quote?outputMint=…&amount=…` | 0.01 USDC | a Jupiter quote, only if `outputMint` is `SAFE` |
| GET | `/api/sanity/{network}/{address}` | 0.005 USDC | price vs the Chainlink ETH/USD feed (EVM) |
| GET | `/api/airdrop/{network}/{address}` | 0.02 USDC | eligible buyers and airdrop calldata (EVM) |

These are the **testnet** paths, paid in test USDC. For real USDC, add a tier prefix: `/api/mainnet/solana/...` or `/api/mainnet/base/...`. See [Tiers and prices](doc:tiers).

## Parameters

- `network`: `solana` (the address is a base58 mint, case-sensitive) or `base`, `eth`, `arbitrum` (the address is `0x…`, lower case).
- `amount` (quote): an integer in the input token's smallest unit. The default input is USDC, so `1000000` is 1 USDC.

## Paying

A paid call without payment answers `402 Payment Required` with a `PAYMENT-REQUIRED` header. Sign the USDC payment and call again with a `PAYMENT-SIGNATURE` header. Libraries do this for you. See [Paying with x402](doc:payments).

## Example: Python, free endpoint

```python
import requests

mint = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"
r = requests.get(f"https://api.longtokit.xyz/api/ui/analyze/solana/{mint}", timeout=20)
risk = r.json()["risk"]
if risk["verdict"] != "SAFE":
    print("do not trade:", risk["flagNames"])
```

## Agent Arena header

To credit paid calls to an [Agent Arena](doc:agent-arena) team, send `x-longtokit-arena: arena-xxxxxxxxxx` with each call.

Full field lists: [API reference](doc:api-reference).
