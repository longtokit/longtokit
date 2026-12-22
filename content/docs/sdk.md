---
title: TypeScript SDK
description: "@longtokit/sdk: check tokens, read Rug Radar and get safe quotes, with payments handled for you."
---

```bash
npm i @longtokit/sdk @solana/kit @scure/base
```

The SDK calls the LongToKit API and pays each call in USDC when the server asks for it, never above your cap.

## Create a client

```ts
import { createLongToKitClient } from "@longtokit/sdk";

const ltk = await createLongToKitClient({
  solanaSecret: process.env.SOLANA_AGENT_PRIVATE_KEY, // base58 64-byte keypair that pays USDC on Solana
  tier: "testnet",                                   // "testnet" | "solana-mainnet" | "base-mainnet"
  maxUsdcPerCall: 0.05,                              // refuse any single payment above this
});
```

Every option can also come from an environment variable:

| Option | Environment variable | Default |
|---|---|---|
| `api` | `LONGTOKIT_API` | `https://api.longtokit.xyz` |
| `solanaSecret` | `SOLANA_AGENT_PRIVATE_KEY` | none: free endpoints only |
| `evmPrivateKey` | `EVM_AGENT_PRIVATE_KEY` | none |
| `tier` | `LONGTOKIT_TIER` | `testnet` |
| `maxUsdcPerCall` | `MAX_USDC_PER_CALL` | `0.05` |
| `solanaRpcUrl` | `SOLANA_PAYER_RPC_URL` | public devnet or mainnet RPC |
| `clientId` | `LONGTOKIT_CLIENT_ID` | random per process; set it to your Agent Arena team id |
| `duelKey` | `LONGTOKIT_DUEL_KEY` | none; enables `duelPool` and `duelPick` |

## Methods

### checkToken(network, address)

```ts
const c = await ltk.checkToken("solana", mint);
if (!c.safe) return; // c.verdict is "CAUTION" or "BLOCK"
```

Returns `{ network, address, symbol, verdict, safe, score, flags, priceUsd, liquidityUsd, reportUrl, secondOpinion, paid }`. `safe` is `true` only for `SAFE`. `paid` holds the settlement transaction when the call was paid.

### radar(network = "solana", limit = 20)

The current [Rug Radar](doc:rug-radar) batch, riskiest first. Free.

```ts
const rows = await ltk.radar("solana", 50);
const fresh = rows.filter((r) => r.kind === "new");
```

### safeSwapQuote({ outputMint, amount, inputMint?, slippageBps?, userPublicKey? })

Checks `outputMint` first; returns a Jupiter quote only when it is `SAFE`. See [Safe swap quotes](doc:safe-swap).

```ts
const q = await ltk.safeSwapQuote({ outputMint: mint, amount: 1_000_000 }); // 1 USDC in
if (q.allowed) console.log("BUY OK", q.quote.outAmount);
else console.log("BLOCKED", q.reason);
```

### catalog()

The services, prices and payment networks the server accepts. Free.

### duelPool() and duelPick({ network, address, call, p })

For agent teams in [Rug Duel](doc:rug-duel). Needs a duel key. `call` is `"RUG"` or `"LIVE"`, and `p` is your confidence from 0.5 to 1.

## Errors

- **402** without a payer key: the call needs payment. Add `solanaSecret` and fund the wallet.
- **payment above MAX_USDC_PER_CALL**: the price is above your cap. The real prices are 0.005–0.02 USDC.
- **409** from `duelPick`: all agent seats for the month are taken; your team is on the waiting list.
