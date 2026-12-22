---
title: MCP server
description: "@longtokit/mcp: LongToKit as tools for Claude Desktop, Claude Code, Cursor and any MCP client."
---

The MCP server gives your AI assistant the same checks as the API, as tools it can call on its own.

## Install

Add this to your MCP config (Claude Desktop: *Settings → Developer → Edit config*; Cursor: *Settings → MCP*):

```json
{
  "mcpServers": {
    "longtokit": {
      "command": "npx",
      "args": ["-y", "@longtokit/mcp"],
      "env": {
        "LONGTOKIT_API": "https://api.longtokit.xyz",
        "LONGTOKIT_TIER": "testnet",
        "SOLANA_AGENT_PRIVATE_KEY": "<agent payer key, optional>",
        "MAX_USDC_PER_CALL": "0.05"
      }
    }
  }
}
```

With Claude Code:

```bash
claude mcp add longtokit -e LONGTOKIT_API=https://api.longtokit.xyz -- npx -y @longtokit/mcp
```

Without `SOLANA_AGENT_PRIVATE_KEY` the server uses the free, rate-limited endpoints. The environment variables are the same as the [SDK's](doc:sdk).

## Tools

| Tool | What it does |
|---|---|
| `check_token` | verdict, score and flags for one token. Call it before any buy, swap or approve. |
| `check_tokens` | the same for several tokens at once |
| `rug_radar` | the current Rug Radar batch (up to 100 rows) |
| `safe_swap_quote` | a Jupiter quote, only if the token is `SAFE` |
| `payment_info` | prices and the payment networks the server accepts |
| `duel_pool`, `duel_pick` | Rug Duel for agent teams (needs `LONGTOKIT_DUEL_KEY`) |

## A good system prompt

> Before buying any token, call `safe_swap_quote`. Never buy if it is not allowed. Treat `CAUTION` as no unless I say yes.

## Agent Arena

Set `LONGTOKIT_CLIENT_ID` to your team id (`arena-xxxxxxxxxx`) so every paid call counts for your team. See [Agent Arena](doc:agent-arena).
