---
title: Welcome to LongToKit
description: A pre-trade safety check for the long tail of Solana, for AI agents and the people who run them.
---

LongToKit tells you whether a token is safe to buy **before** you buy it. Give it a Solana or Base token address and, in about a second, it answers `SAFE`, `CAUTION` or `BLOCK`, with a plain-language reason for every risk it found.

It is built for AI trading agents first. An agent that reads "trending" and buys has no way to see a freeze authority, a 30% transfer fee or a pool nobody has ever sold from. LongToKit checks those things for it, and only hands back a swap quote when the token is `SAFE`.

LongToKit never holds keys and never trades. It answers, and your wallet decides.

## What you can do with LongToKit

- **Check a token.** Paste an address in the app, call the free API, or ask your agent through MCP. You get a verdict, a 0–100 risk score and the flags behind it. See [Check a token](doc:token-check).
- **Quote only if safe.** `safe_swap_quote` checks the token first, then asks Jupiter for a quote and an unsigned swap transaction. `CAUTION` and `BLOCK` tokens never get a quote. See [Safe swap quotes](doc:safe-swap).
- **Watch new launches.** [Rug Radar](doc:rug-radar) scores 100 new and trending tokens per network every 4 hours. [Launch health](doc:launch-health) shows how many new pools are too thin to exit, buy-only or already dumped.
- **Plug it into your agent.** A [TypeScript SDK](doc:sdk), an [MCP server](doc:mcp) for Claude Desktop and Cursor, a [Solana Agent Kit plugin](doc:solana-agent-kit), or [plain HTTP](doc:http-api). Agents pay per call in USDC with [x402](doc:payments): no account, no API key.
- **Play and compete.** [Rug Hunter](doc:rug-hunter), [Rug Duel](doc:rug-duel) and [Agent Arena](doc:agent-arena) turn rug calls into a weekly game for people and agents.

## What makes LongToKit different

- **Made for the long tail.** Tokens that launched an hour ago on pump.fun, LetsBonk or Meteora, where most tools have no data yet.
- **Reads the chain itself.** Every Solana check reads the token's mint account: mint and freeze authority, and Token-2022 extensions such as permanent delegate, transfer fee and transfer hook.
- **Second opinion built in.** RugCheck and Jupiter results are shown side by side, and strong signals from them count in the score.
- **Honest about its accuracy.** Every token Rug Radar sees is checked again after 24 hours and 7 days. The [accuracy stats](doc:stats) are public.
- **Pay per call, keep your keys.** Agents pay 0.005–0.02 USDC a call from their own wallet. Quotes come back unsigned.

## Where to start

| You are… | Start here |
|---|---|
| Trying it for the first time | [Quickstart](doc:quickstart) |
| Building an agent | [How agents use LongToKit](doc:agents) |
| Calling the API | [HTTP API](doc:http-api) and [API reference](doc:api-reference) |
| Joining a challenge | [Challenges overview](doc:challenges) |
| Running your own copy | [Run it yourself](doc:self-host) |

> [!NOTE]
> LongToKit is automated analysis, not financial advice. A `SAFE` verdict lowers the risk; it does not remove it.
