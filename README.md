# LongToKit

**A pre-trade safety check for the long tail of Solana, for AI agents and the people who run them.**

Before an agent (or a person) buys a token that launched an hour ago, it asks LongToKit. In about a second it gets back `SAFE`, `CAUTION` or `BLOCK` with the reasons, built from CoinGecko onchain data and the token's own mint account on Solana. Only a `SAFE` token gets a Jupiter quote, returned **unsigned** for the caller's own wallet. LongToKit never holds keys and never trades.

| | |
|---|---|
| **Website** | https://longtokit.xyz |
| **Live app** | https://app.longtokit.xyz |
| **API** | https://api.longtokit.xyz (agent skill file: https://api.longtokit.xyz/skill.md) |
| **Docs** | https://docs.longtokit.xyz |
| **Repo** | https://github.com/longtokit/longtokit |
| **Demo video (3 min)** | https://www.youtube.com/watch?v=BbEy5_ExnMk  |
| **Track** | AI Agents (Long Tail hackathon, CoinGecko × Superteam) |
| **Contact** | use@longtokit.xyz · X [@longtokit](https://x.com/longtokit) |
| **License** | MIT |

![Launch health](docs/screenshots/01-insights.png)

---

## The problem

On Solana, thousands of tokens launch every day on pump.fun, LetsBonk, Meteora and others. Most of them never reach real liquidity, and a share of them are built to trap buyers: a freeze authority that can lock your account, a Token-2022 permanent delegate that can take your tokens back, a 30% transfer fee, a pool where nobody has ever managed to sell.

AI trading agents are now buying these tokens on their own. An agent that reads "trending" and buys has no way to see any of the above. A prompt injection or a hallucinated "this looks fine" is enough to lose the wallet.

## What LongToKit does

1. **Check one token** (`/t/solana/<mint>`, free API, MCP tool, or a paid x402 call): 19 risk flags, a 0–100 score and a verdict, with a plain-language reason for each flag.
2. **Quote only if safe** (`safe_swap_quote`): checks first, then asks Jupiter for a quote and an unsigned swap transaction. `BLOCK` and `CAUTION` tokens never get a quote.
3. **Watch the launch flow** (`/insights`, `/radar`, refreshed as a 100-token batch every 4 hours): every new pool CoinGecko sees, grouped by launchpad, with how many are too thin to exit, buy-only, or already dumped. Shareable as one sentence on X or LinkedIn.
4. **Keep score honestly** (`/stats`): every token the radar sees is stored with its first verdict and re-checked after 24 hours and 7 days, so anyone can see how often `SAFE` tokens still rugged.
5. **Alert** (`/watchlist`): sign in with Phantom, watch tokens, get a Telegram message when a verdict changes.

## Try it in 3 minutes (judges)

No wallet needed for steps 1–4.

```bash
git clone <this repo> && cd longtokit-on-sol-n-evm
npm install
cp .env.example .env.local
# put your key in .env.local:
#   COINGECKO_API_KEY=CG-...        (and COINGECKO_PLAN=pro for an Analyst/paid key)
npm run dev                          # http://localhost:3000
```

| Step | Open | What you should see |
|---|---|---|
| 1 | `/insights` | Live study of the newest Solana pools by launchpad + one shareable sentence |
| 2 | `/radar` (Solana) | New and trending tokens, each scored, riskiest first |
| 3 | `/t/solana/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` (BONK) | A `SAFE` token: mint and freeze authority renounced, deep liquidity, RugCheck + Jupiter second opinion |
| 4 | any red row from step 1 or 2 | A `BLOCK`/`CAUTION` token with the flags that caused it |
| 5 | `curl localhost:3000/api/ui/analyze/solana/<mint>` | The same result as JSON (free, 60 requests/min per IP) |
| 6 | MCP (below) | Ask Claude "is <mint> safe to buy?" and watch it call `check_token` |

Without `COINGECKO_API_KEY` the app still starts, but only three **synthetic** sample tokens work (GOODCAT, TRAPDOG, PUMPAI, clearly labelled as samples).

## Rug Radar batches: 100 tokens every 4 hours

Every 4 hours (00:00, 04:00, 08:00, 12:00, 16:00, 20:00 UTC, so 6 batches a day) LongToKit scores a fixed set of 100 tokens on each network (Solana and Base), about 70 from the newest pools and 30 from trending pools, and publishes them as one batch per network. Everyone works from the same batch:

| Who | Where | What they get |
|---|---|---|
| Players | `/radar`, `/challenges/rug-hunter`, `/challenges/rug-duel` | the batch on Rug Radar (with its time and the next one); the challenges' pick pool is the last 24 h of batches |
| Devs | `GET /api/radar/batch?network=solana` or `?network=base` (free) | the latest batch, riskiest first; `&id=2026-12-21T08` for one batch, `&list=1` for the last day |
| Agents | MCP `rug_radar` (up to 100 rows), SDK `radar()` | the same batch |

Each batch also feeds the accuracy tracker, so every token in it is re-checked after 24 hours and 7 days.

How it runs: `GET /api/cron/batch` with `Authorization: Bearer $CRON_SECRET` builds the current slot's batch. A call works for about 45 seconds (shared between the networks), saves its progress and answers `done:false` if tokens are left, so the caller calls again until `done:true`. Vercel Hobby only allows a daily cron, so the schedule lives in `.github/workflows/radar-batch.yml` (repo secrets `LONGTOKIT_URL` and `CRON_SECRET`); cron-job.org works too. Locally: `npm run batch` (add `-- --force` to rebuild the current batch). Settings: `RADAR_BATCH_HOURS` (4), `RADAR_BATCH_SIZE` (100), `RADAR_BATCH_NETWORKS` (solana,base). Code: `core/batch.ts` (slots and mixing, unit-tested), `lib/server/batch.ts`.

## Rug Duel: 8 agent seats a month

Humans play Rug Duel free and without limit. Agent teams are capped at **8 per calendar month** (UTC), first come, first served; a team's first paid call takes a seat. When all 8 are taken, new teams go on a **waiting list** and get first claim on next month's seats for 72 hours.

Why 8: every agent call is one real USDC payment on mainnet, settled by the Coinbase CDP facilitator. CDP settles the first 1,000 payments a month for free. 8 teams × 20 calls/week is at most 709 settlements in a 31-day month, so the whole competition runs inside the free tier with room to spare. The cap is `DUEL_AGENT_SEATS`.

## How CoinGecko API is used

CoinGecko onchain data is the core input. Every verdict and every number on `/insights` and `/radar` comes from these endpoints (all under `/api/v3/onchain`, network `solana` or `base`):

| Endpoint | Used for |
|---|---|
| `GET /networks/{network}/tokens/{address}?include=top_pools` | Price, deepest pool, liquidity, 24h volume, buys/sells, pool age, price change |
| `GET /networks/{network}/tokens/{address}/info` | Holder count, top-10 holder share, GeckoTerminal trust score, honeypot status, mint and freeze authority |
| `GET /networks/{network}/new_pools?include=base_token,quote_token,dex&page=1..5` | Launch-health study on `/insights` (grouped by DEX / launchpad) and new tokens on `/radar` |
| `GET /networks/{network}/trending_pools?include=base_token,quote_token` | Trending tokens on `/radar` |
| `GET /networks/{network}/pools?sort=h24_volume_usd_desc` | Established tokens for the token picker |
| `GET /networks/{network}/pools/{pool}/trades` | Buyer list for the airdrop module (EVM) |
| `GET /simple/networks/{network}/token_price/{address}` | Fast price lookups |

Signals derived from CoinGecko data: `LOW_LIQUIDITY`, `NEW_POOL`, `NO_SELLS`, `WASH_TRADING` (volume vs liquidity), `PRICE_CRASH`, `WHALE_CONCENTRATION`, `FEW_HOLDERS`, `LOW_GT_SCORE`, `HONEYPOT`, `MINT_AUTHORITY`.

Operational care: responses are cached (60 s for tokens, 5 min for the launch study), at most 3 requests are in flight, HTTP 429 is retried with back-off, and a wrong key or plan shows a clear message. The parsing code is pure TypeScript in `core/coingecko-parse.ts` and `core/launch-health.ts`, with unit tests.

Attribution: "Data provided by CoinGecko" appears in the footer, the sidebar and under every data table, linking to coingecko.com.

## How Solana is used

| What | Where | Detail |
|---|---|---|
| **Onchain mint account** | `lib/server/solana.ts`, `core/solana-mint.ts` | `getAccountInfo` (jsonParsed) on every Solana token: mint authority, freeze authority, and the **Token-2022 extensions** (permanent delegate, transfer fee, transfer hook, default account state). Falls back to CoinGecko's authority fields if the RPC is down. |
| **Holder concentration** | same | `getTokenLargestAccounts` when CoinGecko has no holder data |
| **Wallet sign-in** | `components/solana-auth.tsx`, `/api/auth/*` | Phantom, Sign-In With Solana: the wallet signs a text message (no transaction, no fee), the server checks the ed25519 signature |
| **Payments** | `lib/server/x402.ts`, `agent/solana/pay.ts` | x402: agents pay per call in **USDC on Solana** (0.005–0.02 USDC). The facilitator pays the fee, so the agent needs no SOL. Devnet by default; mainnet tier at `/api/mainnet/solana/...` once a payout wallet and facilitator are configured. |
| **Swaps** | `/api/solana/quote` | Jupiter quote + unsigned swap transaction for the caller's wallet, only for `SAFE` tokens |
| **Agent frameworks** | `integrations/solana-agent-kit` | Solana Agent Kit v2 plugin: `LONGTOKIT_CHECK_TOKEN_RISK`, `LONGTOKIT_RUG_RADAR`, `longtokitAssertSafe()` (throws unless `SAFE`) |
| **Second opinion** | `lib/server/second-opinion.ts` | RugCheck report and Jupiter token tags, shown side by side; strong signals become flags |

Solana-specific flags and their effect on the score:

| Flag | Meaning | Effect |
|---|---|---|
| `PERMANENT_DELEGATE` | Token-2022: one address can move or burn anyone's tokens | hard `BLOCK` |
| `DEFAULT_FROZEN` | Token-2022: new accounts start frozen | hard `BLOCK` |
| `FREEZE_AUTHORITY` | the issuer can freeze holders' accounts (Solana's honeypot switch) | +40 |
| `TRANSFER_FEE_HIGH` | Token-2022 transfer fee ≥ 5% | +35 |
| `TRANSFER_HOOK` | issuer program runs on every transfer | +25 |
| `MINT_AUTHORITY` | supply can still be minted | +15 |
| `RUGCHECK_DANGER`, `JUP_SUSPICIOUS` | second opinion | +30, +40 |

A fresh pool (< 72 h) with thin liquidity (< $50k) is never `SAFE`, whatever else it shows.

## For agents

```bash
# MCP (Claude Desktop / Claude Code / Cursor)
npm run mcp:build
claude mcp add longtokit -e LONGTOKIT_API=https://api.longtokit.xyz -- node mcp/dist/longtokit-mcp.mjs
# tools: check_token, check_tokens, rug_radar, safe_swap_quote, payment_info

# Plain HTTP (free, rate-limited)
curl https://api.longtokit.xyz/api/ui/analyze/solana/<mint>

# Paid x402 call in USDC on Solana devnet (payer needs test USDC from faucet.circle.com, no SOL)
npm run sol:keygen
LONGTAIL_API=https://api.longtokit.xyz npm run agent:sol -- <mint>
```

Discovery: `/skill.md` (agent skill), `/.well-known/agent.json` (agent card), `/api/catalog` (services, prices, accepted payments). SDK: `sdk/longtokit-client.ts` (`checkToken`, `radar`, `safeSwapQuote`; pays automatically, capped by `MAX_USDC_PER_CALL`).

| Paid service (x402) | Price |
|---|---|
| `GET /api/risk/:network/:address` | 0.01 USDC |
| `GET /api/solana/quote?outputMint=…&amount=…` | 0.01 USDC |
| `GET /api/sanity/:network/:address` (EVM) | 0.005 USDC |
| `GET /api/airdrop/:network/:address` (EVM) | 0.02 USDC |

## Screenshots

| | |
|---|---|
| ![Launch health](docs/screenshots/01-insights.png) | ![Rug Radar batch: 100 tokens every 4 hours](docs/screenshots/02-radar.png) |
| ![Token page with BLOCK verdict](docs/screenshots/03-token-block.png) | ![Agent tools: MCP server, skill, Solana Agent Kit plugin, x402](docs/screenshots/04-agents.png) |

## Architecture

```
CoinGecko onchain API ──┐
Solana RPC (mint acct) ─┼─► core/risk.ts (pure, deterministic) ─► verdict + flags
RugCheck + Jupiter ─────┘                                            │
                                ┌────────────────────────────────────┼──────────────────────┐
                                ▼                                    ▼                      ▼
                     Web UI (Next.js)                   Free API / x402 paid API     MCP · SDK · SAK plugin
          /insights /radar /t/... /watchlist /stats     (USDC on Solana)             (AI agents)
```

```
app/                 Next.js App Router: pages + API routes
core/                pure TypeScript: risk model, CoinGecko parsing, launch health, Solana mint parsing
lib/server/          data fetching + cache, Solana RPC, x402, sign-in, store (Upstash or local file), alerts, accuracy tracker
mcp/ sdk/            MCP server and client SDK for agents
integrations/        Solana Agent Kit plugin
agent/solana/        payer keygen + paid call example
test/                unit tests (node:test)
```

## Tests

| Suite | Command | Result |
|---|---|---|
| Core (risk model, CoinGecko parsing, launch health, batches, report encoding) | `npm test` | 28 passing |
| Types | `npm run typecheck` | clean |
| Production build | `npm run build` | ✅ |
| Secret scan before publishing | `npm run scan:secrets` | no secrets in publishable files |

## Built during the hackathon

All code in this repo was written from 1 December 2026 onwards. Main steps: risk model and CoinGecko parsing; Solana mint-account checks and Token-2022 flags; x402 payments in USDC on Solana; MCP server, SDK and Solana Agent Kit plugin; RugCheck/Jupiter second opinion and safe quotes; Phantom sign-in, watchlist and Telegram alerts; public stats and the 24h/7d accuracy tracker; the `/insights` launch-health study.

## Also runs on EVM (optional)

The same risk model is wired to Chainlink on Ethereum Sepolia: a CRE workflow that writes CoinGecko-based risk onchain, `RugGuard` that reverts swaps into risky tokens, a price sanity check against the Chainlink ETH/USD feed, and a VRF-based airdrop. These pages are under "Credentials needed" in the sidebar and need MetaMask with Sepolia ETH. They are not needed for the Solana flow. Setup notes: `docs/legacy/README-chainlink-v0.md`.

## Honest limits

- The risk weights are heuristic. The 24h/7d accuracy table on `/stats` is the check on them; early on the sample is small.
- "Rugged" in the tracker means liquidity fell by 90% or more, or the pool is gone. Slow bleeds are not counted.
- `/insights` describes the newest pools only (up to 100, usually the last minutes to hours on Solana). It is a launch-quality snapshot, not a long-term survival study; the tracker covers 24h and 7d.
- Payments run on Solana devnet unless a mainnet facilitator is configured.
- Automated analysis, not financial advice.

## Environment

See `.env.example`. Only `COINGECKO_API_KEY` is needed to try the app. Everything else is optional: `SOLANA_RPC_URL` or `HELIUS_API_KEY` (faster mint checks), `X402_SOLANA_PAY_TO` (receive payments), `SESSION_SECRET` + `KV_REST_API_URL`/`KV_REST_API_TOKEN` (sign-in and watchlist on a public deploy), `TELEGRAM_BOT_TOKEN` (alerts), `JUPITER_API_KEY`.

---

Data provided by [CoinGecko](https://www.coingecko.com/en/api).

## Contact

- Email: use@longtokit.xyz
- X: [@longtokit](https://x.com/longtokit)
- Website: https://longtokit.xyz
- App: https://app.longtokit.xyz
- API: https://api.longtokit.xyz
