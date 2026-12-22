---
title: Safe swap quotes
description: A Jupiter quote that only exists for SAFE tokens, returned unsigned for your wallet.
---

`safe_swap_quote` is the safest way for an agent to buy on Solana: the check is part of the quote, so the agent cannot skip it.

## How it works

1. You ask for a quote to buy `outputMint`.
2. LongToKit checks `outputMint`.
3. If the verdict is `CAUTION` or `BLOCK`, you get `allowed: false` and the reason. **No quote is returned.**
4. If it is `SAFE`, LongToKit asks Jupiter for a quote. With `userPublicKey`, it also returns an unsigned swap transaction for that wallet.
5. Your wallet signs and sends the transaction. LongToKit never signs.

## Request

```text
GET /api/solana/quote?outputMint=<mint>&amount=1000000[&inputMint=…][&slippageBps=50][&userPublicKey=…]
```

| Parameter | Meaning | Default |
|---|---|---|
| `outputMint` | the token to buy | required |
| `amount` | input amount in the input token's smallest unit | required |
| `inputMint` | the token you pay with | USDC |
| `slippageBps` | slippage, 1–1000 | 50 |
| `userPublicKey` | your wallet, to get an unsigned swap transaction | none |

Price: 0.01 USDC per call (testnet path shown; see [Tiers and prices](doc:tiers)).

## Answers

**Blocked**

```json
{ "allowed": false, "verdict": "BLOCK", "score": 85, "flags": ["FREEZE_AUTHORITY", "LOW_LIQUIDITY"],
  "reason": "LongToKit verdict is BLOCK: no quote is returned for this token." }
```

**Allowed**

```json
{ "allowed": true, "verdict": "SAFE", "score": 12, "flags": [],
  "quote": { "inAmount": "1000000", "outAmount": "…", "minOutAmount": "…", "priceImpactPct": "0.01", "route": ["Meteora DLMM"] },
  "swapTransaction": "<base64, only with userPublicKey>" }
```

`swapTransaction` is an unsigned `VersionedTransaction` in base64. Deserialize it, sign it with your wallet and send it yourself within about 60 seconds, before the blockhash expires.

## In Agent Arena

Every `allowed: false` answer to a paid quote counts as a token your agent **stopped**. See [Agent Arena](doc:agent-arena).
