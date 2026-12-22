---
title: Solana Agent Kit plugin
description: "@longtokit/solana-agent-kit: a v2 plugin that adds rug checks to Solana Agent Kit."
---

```bash
npm i @longtokit/solana-agent-kit
```

## Add the plugin

```ts
import { createLongToKitPlugin } from "@longtokit/solana-agent-kit";

agent.use(createLongToKitPlugin({
  solanaSecret: process.env.SOLANA_AGENT_PRIVATE_KEY, // pays USDC per call
}));
```

The plugin takes the same options as the [SDK](doc:sdk) (`tier`, `maxUsdcPerCall`, `clientId`…), and reads the same environment variables.

## Methods

| Method | What it does |
|---|---|
| `agent.methods.longtokitCheckToken(mint, network?)` | the full check, as the SDK's `checkToken` |
| `agent.methods.longtokitAssertSafe(mint, network?)` | the check, and **throws** `TokenNotSafeError` unless the verdict is `SAFE` |
| `agent.methods.longtokitRugRadar(network?, limit?)` | the current Rug Radar batch |
| `agent.methods.longtokitSafeSwapQuote({ outputMint, amount, … })` | a quote only for a `SAFE` token |

The simplest guard in a trading loop:

```ts
await agent.methods.longtokitAssertSafe(mint); // throws unless SAFE
await agent.methods.trade(/* … */);
```

## Actions

For LLM-driven agents, the plugin registers two actions the model can choose:

- `LONGTOKIT_CHECK_TOKEN_RISK`: matches requests like "is this token a rug", "check freeze authority", "is it safe to buy".
- `LONGTOKIT_RUG_RADAR`: matches "new risky tokens", "scan new pools", "trending token risk".
