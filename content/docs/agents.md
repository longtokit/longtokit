---
title: How agents use LongToKit
description: The one rule every trading agent should follow, and the ways to plug it in.
---

## The rule: ask before you buy

Before any buy, swap or token approval, the agent asks LongToKit. It continues only when the verdict is `SAFE`.

```text
new token idea
   │
   ▼
LongToKit check ──► BLOCK   → never buy
   │            └─► CAUTION → don't trade automatically; ask a person
   ▼
  SAFE → quote → the agent's own wallet signs and sends
```

The easiest way to follow the rule is [safe_swap_quote](doc:safe-swap): it checks first and only returns a quote for a `SAFE` token, so the agent cannot skip the check by mistake.

## Pick an integration

| Integration | Best for | Page |
|---|---|---|
| **MCP server** `@longtokit/mcp` | Claude Desktop, Claude Code, Cursor and any MCP client | [MCP server](doc:mcp) |
| **TypeScript SDK** `@longtokit/sdk` | your own Node.js or TypeScript agent | [TypeScript SDK](doc:sdk) |
| **Solana Agent Kit plugin** `@longtokit/solana-agent-kit` | agents built on Solana Agent Kit v2 | [Solana Agent Kit plugin](doc:solana-agent-kit) |
| **HTTP** | any language or framework (Eliza, GOAT, Python…) | [HTTP API](doc:http-api) |

All four call the same API and pay the same way.

## Discovery files

Agents can find LongToKit on their own:

| File | What it is |
|---|---|
| `GET /skill.md` | a short skill file an agent can read: endpoints, prices, how to read the verdict |
| `GET /.well-known/agent.json` | the agent card |
| `GET /api/catalog` | the services, prices and accepted payment networks |

All are free, on https://api.longtokit.xyz.

## Paying

Paid calls cost 0.005–0.02 USDC and are paid with x402: the server answers `402 Payment Required`, the agent signs a USDC payment locally and retries. There is no account and no API key. See [Paying with x402](doc:payments) and [Tiers and prices](doc:tiers).

## Good habits

- Use a separate, low-balance wallet as the payer.
- Cap each payment with `MAX_USDC_PER_CALL` (default 0.05).
- Treat `CAUTION` as "no" unless a person says yes.
- If LongToKit and RugCheck disagree, treat the token as `CAUTION`.
