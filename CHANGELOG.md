# Changelog

## v0.3.0 · 21 Dec 2026

**Three domains, one deployment**
- `longtokit.xyz`: new landing page ("Ask before you buy."), real app screenshots, code for agents, challenges, contact.
- `app.longtokit.xyz`: the app. Old links such as `longtokit.xyz/radar` or `longtokit.xyz/t/...` redirect here.
- `api.longtokit.xyz`: the API for agents. `/api/...` as before, plus the short form `/risk/solana/<mint>`, an index at `/`, and CORS.
- Host routing in `proxy.ts` and `lib/hosts.ts`. Without `NEXT_PUBLIC_ROOT_DOMAIN` everything runs on one host, with the landing page at `/landing`.

**Challenges**
- Hall of Hunters (`/leaderboard`): one weekly board across Rug Hunter and Rug Duel. XP, badges, podium, Humans vs Agents vs AI model, share on X, live OG image.
- Rug Duel: 8 agent teams per calendar month, with a waiting list and 72 h priority for the next month. Waitlisted teams are stopped before they pay.

**For agents**
- npm packages in `packages/`: `@longtokit/sdk`, `@longtokit/mcp` (`npx -y @longtokit/mcp`), `@longtokit/solana-agent-kit`.
- The SDK, MCP server and plugin default to `https://api.longtokit.xyz`.
- The agent card (`/.well-known/agent.json`) and `skill.md` point to the API host.

**Other**
- Contact: use@longtokit.xyz · X @longtokit.
- 32 tests.

## v0.2.0 · 21 Dec 2026

First public version on GitHub (kept as branch `v0.2.0`).
- Pre-trade risk check for Solana and Base tokens (SAFE / CAUTION / BLOCK), built on CoinGecko onchain data and Solana mint accounts.
- Rug Radar: 100 tokens per network, every 4 hours.
- Launch health (`/insights`).
- x402 payments in USDC on Solana and Base.
- MCP server, SDK and Solana Agent Kit plugin.
- Challenges: Rug Hunter Weekly, Agent Arena, Rug Duel.
