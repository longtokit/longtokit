---
title: Quickstart
description: Check your first token in the app, with curl and from an agent.
---

Three ways to try LongToKit, from no setup at all to a paid agent call.

## 1. In the app (no wallet needed)

1. Open app:/ and press **⌘K** (Ctrl K on Windows).
2. Paste a Solana mint address or a Base token address and choose **Open token report**.
3. Read the verdict at the top of the token page, then the flags under it.

Try BONK, a well-known token: `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`. It should come back `SAFE`: mint and freeze authority renounced, deep liquidity. Then open any red row on [Rug Radar](doc:rug-radar) to see a `BLOCK`.

## 2. With curl (free, rate-limited)

```bash
curl https://api.longtokit.xyz/api/ui/analyze/solana/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263
```

The free endpoint returns the same result as the paid one and allows about 60 requests a minute per IP. It is meant for trying things out; agents in production should use the paid endpoints.

## 3. From an AI agent

The quickest way is the MCP server. Add this to your Claude Desktop or Cursor MCP config:

```json
{
  "mcpServers": {
    "longtokit": {
      "command": "npx",
      "args": ["-y", "@longtokit/mcp"],
      "env": { "LONGTOKIT_API": "https://api.longtokit.xyz" }
    }
  }
}
```

Restart the app and ask: *"Is DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 safe to buy?"* The agent calls `check_token` and reads you the verdict.

Without a payer key, the MCP server uses the free endpoints. To make paid calls, add a wallet: see [MCP server](doc:mcp) and [Paying with x402](doc:payments).

## 4. Your first paid call (devnet, free test USDC)

```bash
npm i @longtokit/sdk @solana/kit @scure/base
```

```ts
import { createLongToKitClient } from "@longtokit/sdk";

const ltk = await createLongToKitClient({
  solanaSecret: process.env.SOLANA_AGENT_PRIVATE_KEY, // a separate, low-balance wallet
  tier: "testnet",                                   // USDC on Solana devnet
  maxUsdcPerCall: 0.05,
});

const check = await ltk.checkToken("solana", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");
console.log(check.verdict, check.score, check.flags); // e.g. "SAFE" 12 []
```

Fund the wallet with free test USDC at https://faucet.circle.com (choose Solana Devnet). The wallet needs **no SOL**: the payment facilitator pays the network fee.

## Next steps

- [How the risk check works](doc:verdicts): what the verdicts and flags mean.
- [How agents use LongToKit](doc:agents): the pattern every agent should follow.
- [Tiers and prices](doc:tiers): moving from devnet to mainnet.
