---
title: Check a token
description: The token page, what each part means and how to open it.
---

The token page is the heart of the app. It shows the verdict, the score, every flag with its reason, and the second opinion.

## Open a token

- Press **⌘K** (Ctrl K on Windows) anywhere in the app and paste a token address: a Solana mint, or a `0x…` address on Base. Choose **Open token report**.
- Or open it by URL: `app.longtokit.xyz/t/solana/<mint>` or `app.longtokit.xyz/t/base/<address>`.
- Or click any row on [Rug Radar](doc:rug-radar), the [watchlist](doc:watchlist) or the token picker.

> [!TIP]
> Solana mints are base58 and case-sensitive. Base addresses start with `0x` and are lower-cased by LongToKit.

## What the page shows

| Part | What it tells you |
|---|---|
| **Verdict** | `SAFE`, `CAUTION` or `BLOCK`, in green, amber or red |
| **Score** | 0–100, higher is riskier. See [How the risk check works](doc:verdicts). |
| **Flags** | each risk found, with one sentence on why it matters |
| **Market** | price, liquidity of the deepest pool, 24h volume, buys and sells, pool age |
| **Holders** | holder count and the share held by the top 10 |
| **Mint account** (Solana) | mint authority, freeze authority and Token-2022 extensions, read from the chain |
| **Second opinion** (Solana) | RugCheck score and risks, Jupiter verified status and organic score |

## The same check as JSON

The app, the free API and the paid API all run the same model:

```bash
# free, rate-limited (about 60 requests a minute per IP)
curl https://api.longtokit.xyz/api/ui/analyze/solana/<mint>

# paid, 0.01 USDC per call (see Paying with x402)
GET https://api.longtokit.xyz/api/risk/solana/<mint>
```

The answer is `{ snapshot, risk: { verdict, score, flagNames } }`. See the [API reference](doc:api-reference).

## Without a CoinGecko key

On a self-hosted copy without `COINGECKO_API_KEY`, only three synthetic sample tokens work (GOODCAT, TRAPDOG, PUMPAI). They are clearly labelled as samples. See [Run it yourself](doc:self-host).
