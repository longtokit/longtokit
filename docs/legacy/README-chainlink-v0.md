# LongToKit

> **Pre-trade safety for AI agents on Solana (and EVM).** Before an agent buys a long-tail token it asks LongToKit: one MCP tool, or one x402 call for 0.01 USDC. Rugs and honeypots get `BLOCK`; only `SAFE` tokens get a Jupiter quote, returned unsigned for the agent's own wallet. LongToKit never holds keys or trades.

## Quickstart for Solana agents

```bash
# 1. MCP (Claude Desktop / Claude Code / Cursor)
claude mcp add longtokit -e LONGTOKIT_API=https://<your-deployment> -- node mcp/dist/longtokit-mcp.mjs
#    tools: check_token, check_tokens, rug_radar, safe_swap_quote, payment_info

# 2. Plain HTTP (free, rate-limited)
curl https://<your-deployment>/api/ui/analyze/solana/<mint>

# 3. Paid x402 call in USDC on Solana (the agent needs USDC, no SOL)
npm run sol:keygen && LONGTAIL_API=https://<your-deployment> npm run agent:sol -- <mint>
```

- Agent skill: `/skill.md` · agent card: `/.well-known/agent.json` · Solana Agent Kit plugin: `integrations/solana-agent-kit`
- Signals: CoinGecko onchain data, Solana mint account (mint/freeze authority, Token-2022 permanent delegate, transfer fee/hook, default frozen), RugCheck + Jupiter as second opinion
- Public usage and accuracy: `/stats` · printable one-pager: `/pitch`
- License: MIT · Data: CoinGecko onchain API (attribution kept) · Automated analysis, not financial advice

---


**Safety rails for AI agents trading long-tail tokens. CoinGecko onchain data, verified and enforced with Chainlink.**

Chainlink Data Feeds cover the major assets. The long-tail tokens AI agents actually trade (memecoins, fresh launches, small-cap DeFi) have no oracle, no onchain risk data, and nothing that stops an agent from buying a honeypot. LongToKit adds five modules, all live on **Ethereum Sepolia** through a **Next.js** UI:

| # | Module | Chainlink | What it does |
|---|--------|-----------|--------------|
| 1 | **Long-tail Oracle** | **CRE** (HTTP + consensus + EVM write) | Every DON node fetches CoinGecko onchain data. Median consensus runs on each field, a deterministic risk score is computed, and the signed report lands in `LongToOracle` through the Chainlink forwarder. |
| 2 | **Agent-payable catalog** | CRE workflows + **x402** | `/api/catalog`, then pay per call in USDC (HTTP 402) on Base Sepolia. No API keys. |
| 3 | **RugGuard** | CRE data, enforced onchain | Agents swap through `guardedCall()`. The call reverts on honeypot, high risk, low liquidity or stale data. |
| 6 | **Hybrid sanity check** | **Data Feeds** ETH/USD | CoinGecko USD price vs pool price (ETH) × Chainlink ETH/USD. A gap over 3% is blocked. |
| 8 | **Fair airdrop** | **VRF v2.5** | The eligible list comes from CoinGecko trades and its hash is committed onchain. VRF draws unique winners. |

## Live CoinGecko data

Put the key in `.env.local` (Next.js) **and** `cre/.env` (CRE workflow), then restart `npm run dev`:

```bash
COINGECKO_API_KEY=CG-xxxxxxxx     # demo key; for a paid key also set COINGECKO_PLAN=pro
```

With the key set:
- The token picker lists **live presets** (AERO, BRETT, DEGEN), **trending pools** and **new pools** on Base (or eth / arbitrum / optimism), and you can paste any `0x…` address.
- The **#1 Oracle** pushes live prices + risk for the presets + top trending tokens (max 8 per report). Tokens CoinGecko can't price are skipped and listed.
- **#8 Airdrop** builds eligibility from the pool's real last-24h trades (buyers ≥ min $, ranked by volume, max 100 wallets). If the token is the quote side of its pool, buy and sell are flipped correctly.
- **#6 Sanity** shows a feed-health line comparing the Sepolia Chainlink ETH/USD with CoinGecko's live WETH price, so testnet feed drift is visible.
- The server caches CoinGecko responses for 60 s (CoinGecko's own refresh interval), keeps at most 3 requests in flight and retries on HTTP 429, so it stays within the demo plan's rate limit.
- A bad key surfaces as a clear 401/403 message in the UI.

## Run it

```bash
npm install
cp .env.example .env.local      # optional: COINGECKO_API_KEY, X402_PAY_TO
npm run dev                      # http://localhost:3000
```

The UI follows a light "Chainlink blue" design: a dark grid hero on the home page, then one page per rail. Each page has **one primary button** and shows the live onchain result directly (tables of tokens with ALLOWED/BLOCKED, USE PRICE/REJECT, winners). Environment values are read from `.env.local`; the UI never asks for them.

Then, in the browser with MetaMask on **Sepolia** (about 0.3 Sepolia ETH from faucets.chain.link):

1. **Setup → Deploy all**: deploys LongToOracle, RugGuard, HybridSanityChecker, FairAirdrop and MockRouter (5 transactions).
2. **Setup → Set up VRF**: creates a VRF v2.5 subscription, funds it with native ETH, adds the consumer and wires the config (4 transactions).
3. **#1 Oracle → Push report**: sends the CRE-format report (109-byte metadata + payload) through Chainlink's Sepolia `MockKeystoneForwarder`, the same path `cre workflow simulate --broadcast` takes. To run the real workflow instead, use the CRE CLI commands shown on the Setup page.
4. **#3 RugGuard**: `guardedCall(swap)` succeeds for GOODCAT and reverts `TradeBlocked(..., BLOCKING_FLAG)` for TRAPDOG.
5. **#6 Sanity**: the contract reads the live Chainlink ETH/USD feed. GOODCAT is consistent, PUMPAI diverges by about 39%.
6. **#8 Airdrop**: commits the list, requests VRF and waits 1–3 minutes for the callback. The winners then appear.
7. **#2 x402**: set `X402_PAY_TO` and restart. "Pay & call" switches the wallet to Base Sepolia and signs a USDC authorization (faucet.circle.com).

Every page links each transaction to Sepolia Etherscan. The deployment is stored in your browser; Setup → Step 3 prints `NEXT_PUBLIC_DEPLOYMENT` so every visitor sees the same contracts.

### Real CRE workflow (DON-style execution)

```bash
cd cre/longto-oracle && bun install && bun test && bun x cre-compile main.ts dist/workflow.wasm
# set oracleAddress in config.staging.json (Setup page prints it); CRE_ETH_PRIVATE_KEY + COINGECKO_API_KEY in cre/.env
cd .. && cre login && cre workflow simulate longto-oracle --target staging-settings --broadcast
```

## Repo layout

```
app/                    Next.js App Router UI (Analyzer, Setup, #1 #3 #6 #8 #2) + API routes
  api/risk|sanity|airdrop/[network]/[address]   x402-paid endpoints (@x402/next withX402)
  api/ui/*              free endpoints used by the dashboard itself
lib/actions.ts          all onchain actions (deploy, VRF setup, push report, guarded swap, airdrop), shared by UI + e2e test
lib/chain.ts            Chainlink Sepolia addresses + ABIs
lib/cre-metadata.ts     CRE/Keystone raw report builder (109-byte header)
core/                   pure TS risk / sanity / CoinGecko parsing / report encoding, shared with the CRE WASM
cre/longto-oracle/    Chainlink CRE workflow (TypeScript SDK) + unit test
contracts/              Solidity + Hardhat tests (10) + deploy script
agent/demo-agent.ts     headless agent: discover → pay (x402) → decide → airdrop
fixtures/               SYNTHETIC sample tokens (GOODCAT, TRAPDOG, PUMPAI) shaped like CoinGecko responses
```

## Tests

| Suite | Command | Result |
|---|---|---|
| Solidity | `cd contracts && npx hardhat test` | 10 passing |
| CRE workflow | `cd cre/longto-oracle && bun test` | 1 passing (10 assertions), WASM build ✅ |
| Core TS | `npm test` | 8 passing (incl. live-shape parsing: quote-side tokens, discovery, trades) |
| **E2E onchain flow** (UI code paths on a local chain) | `cd contracts && npx hardhat node` then `npm run e2e:local` | deploy → VRF setup → push report → guard pass/block → sanity → VRF draw ✅ |
| Next.js build | `npm run build` | ✅ |

## Chainlink addresses (Ethereum Sepolia)

| Item | Address |
|---|---|
| CRE MockKeystoneForwarder (simulation) | `0x15fC6ae953E024d975e77382eEeC56A9101f9F88` |
| ETH / USD Data Feed | `0x694AA1769357215DE4FAC081bf1f309aDC325306` |
| VRF v2.5 Coordinator | `0x9DdfaCa8183c41ad55329BdeeD9F6A8d53168B1B` |
| VRF key hash | `0x787d74caea10b2b357790d5b5247c2f63d1d91572a9846f780606e4d953677ae` |

After deploying the workflow to a production DON, call `LongToOracle.setForwarder()` with the production KeystoneForwarder.

## Honest limits

- The sample tokens are synthetic. With `COINGECKO_API_KEY` any Base token works (enter `base:0x…`).
- The sample pools' ETH prices are rescaled to the live Chainlink ETH/USD so the onchain sanity check is meaningful on Sepolia. Real tokens use their Base pool's ETH price × the Sepolia ETH/USD feed.
- The risk weights are heuristic. `FairAirdrop` stores the eligible list onchain, which is fine for a few hundred wallets; use a Merkle root beyond that.

## Networks: Base + Solana (S0)

LongToKit analyses tokens on **Base** and **Solana** from the same CoinGecko onchain API (`network=base` / `network=solana`).

| | Base (EVM) | Solana |
|---|---|---|
| Address format | `0x` + 40 hex, stored lowercase | base58 mint (32–44 chars), **case-sensitive** |
| Rug Radar, token page `/t/{network}/{address}`, Watchlist, ⌘K search | ✔ | ✔ |
| Risk flags | all | all except `HONEYPOT_UNKNOWN` (no EVM-style honeypot on Solana); `MINT_AUTHORITY` comes from CoinGecko token info |
| Chainlink price sanity check | ✔ (ETH-native pools) | n/a |
| Onchain enforcement (RugGuard, oracle history) | ✔ Sepolia | not yet; call the API before a Jupiter swap |

Network helpers live in `core/networks.ts` (`normAddr`, `isTokenAddress`, `parseTokenRef`).

### Solana mint checks (S1)

For Solana tokens the server also reads the **mint account onchain** (`getAccountInfo`, jsonParsed) via `SOLANA_RPC_URL`, or Helius when `HELIUS_API_KEY` is set, or the public mainnet RPC. If the RPC is unreachable, CoinGecko's `mint_authority` / `freeze_authority` fields are used instead.

| Flag | Meaning | Effect |
|---|---|---|
| `MINT_AUTHORITY` | supply can still be minted | +15 |
| `FREEZE_AUTHORITY` | issuer can freeze holders' accounts (Solana's honeypot switch) | +40 → at least CAUTION |
| `PERMANENT_DELEGATE` | Token-2022: one address can move/burn anyone's tokens | **hard BLOCK** |
| `DEFAULT_FROZEN` | Token-2022: new accounts start frozen | **hard BLOCK** |
| `TRANSFER_FEE_HIGH` | Token-2022 transfer fee ≥ 5% | +35 |
| `TRANSFER_HOOK` | Token-2022: issuer program runs on every transfer | +25 |
| `WHALE_CONCENTRATION` | top 10 > 50% (CoinGecko; falls back to `getTokenLargestAccounts`, pool vaults included) | +15 |

Parsing is pure and shared with the CRE build: `core/solana-mint.ts`. Server side: `lib/server/solana.ts` (10-minute cache).

## Paying the API on Solana (S2)

Every paid route (`/api/risk/:network/:address`, `/api/sanity/…`, `/api/airdrop/…`) can advertise **two** x402 payment options in the same `402` response: USDC on the EVM network (`X402_PAY_TO`, `X402_NETWORK`) and **USDC on Solana** (`X402_SOLANA_PAY_TO`). Agents pay with whichever they support; `GET /api/catalog` lists them under `paymentOptions`.

| Env (server) | Default | |
|---|---|---|
| `X402_SOLANA_PAY_TO` | – | base58 wallet that receives USDC; unset = Solana payments off |
| `X402_SOLANA_NETWORK` | `devnet` | `devnet`, `mainnet`, or a CAIP-2 id |
| `X402_SOLANA_FACILITATOR` | `https://x402.org/facilitator` | x402.org settles **devnet only**; use a facilitator that lists Solana mainnet in `/supported` for mainnet |

Buyer side: `npm run sol:keygen` (new payer wallet → `.env.local`), fund it with USDC (devnet: faucet.circle.com), then `npm run agent:sol -- <mint>`. No SOL is needed: the facilitator is the fee payer. `MAX_USDC_PER_CALL` (default 0.05) caps every payment. Full guide (Vietnamese): `docs/solana/huong-dan-tra-phi-x402-solana.md`.

## For agents: MCP server, SKILL.md, Solana Agent Kit plugin (S3)

| Piece | Where | Use |
|---|---|---|
| `sdk/longtokit-client.ts` | shared client | `createLongToKitClient({ api, solanaSecret \| evmPrivateKey })` → `checkToken`, `radar`, `catalog`; pays x402 automatically, capped by `MAX_USDC_PER_CALL` |
| `mcp/server.ts` → `mcp/dist/longtokit-mcp.mjs` | MCP (stdio) | tools `check_token`, `check_tokens`, `rug_radar`, `payment_info`. Run `npm run mcp` or build with `npm run mcp:build` |
| `integrations/solana-agent-kit/index.ts` | SAK v2 plugin | actions `LONGTOKIT_CHECK_TOKEN_RISK`, `LONGTOKIT_RUG_RADAR`; methods `longtokitCheckToken`, `longtokitAssertSafe` (throws unless SAFE), `longtokitRugRadar` |
| `public/skill.md` → `/skill.md` | skill guide | endpoints, x402 payment, verdict rules |
| `app/.well-known/agent.json` | agent card | discovery: skills, prices, accepted payments |

Claude Code: `claude mcp add longtokit -e LONGTOKIT_API=https://<domain> -e SOLANA_AGENT_PRIVATE_KEY=<payer> -- node /abs/path/mcp/dist/longtokit-mcp.mjs`. Without a key the MCP server uses the free, rate-limited endpoint. Guide (Vietnamese): `docs/solana/s3-mcp-skill-plugin-v1.md`.

### S4a: RugCheck + Jupiter (second opinion and safe quote)

- Solana tokens now carry `snapshot.secondOpinion` (RugCheck summary + Jupiter token info), shown in the "Second opinion" rows on the token page. New flags: `RUGCHECK_DANGER`, `JUP_SUSPICIOUS`, `NOT_VERIFIED_JUP`.
- `GET /api/solana/quote?outputMint=<mint>&amount=<raw>` (x402, $0.01): returns a Jupiter quote only when the token is SAFE; add `userPublicKey` to get an unsigned swap transaction for your own wallet. LongToKit never signs.
- SDK `safeSwapQuote()`, MCP tool `safe_swap_quote`, SAK method `longtokitSafeSwapQuote`.
- Env (optional): `JUPITER_API_KEY` (portal.jup.ag; without it the keyless `lite-api.jup.ag` host is tried), `RUGCHECK_API_URL`, `JUPITER_API_URL`.

### S4b: Phantom sign-in, server watchlist, Telegram alerts

- **Phantom sign-in** (Sign-In With Solana): `/api/auth/nonce` → wallet signs a text message (no transaction, no fee) → `/api/auth/verify` checks the ed25519 signature and sets an HMAC session cookie.
- **Server watchlist**: after sign-in the browser and server lists are merged and kept in sync (`/api/me/watchlist`). Storage: Vercel KV / Upstash (`KV_REST_API_URL`, `KV_REST_API_TOKEN`) or `.data/store.json` locally.
- **Telegram alerts**: Watchlist → "Connect Telegram" → open the bot, press Start → confirm. `/api/cron/alerts` (Bearer `CRON_SECRET`) re-checks every linked watchlist and sends a message when a verdict changes or the score moves by 20+. Run it locally with `npm run alerts:check`; `vercel.json` schedules it daily (Hobby limit; use an external cron for more often).
- **Agents menu**: `Chainlink for Agents` (EVM, `/agents`) and `Solana AI` (Solana, `/agents/solana`).
- Env: `SESSION_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` (optional), `CRON_SECRET`, `KV_REST_API_URL`, `KV_REST_API_TOKEN`.


### S5b: public stats, accuracy tracker, open-source prep

- `/stats`: anonymous counters (checks, verdicts, agent/MCP calls, paid x402 calls, safe quotes, signed-in wallets) + 30-day chart.
- Accuracy tracker v0: every token Rug Radar sees is stored with its first verdict and re-checked after 24h and 7d (rugged = liquidity drop >= 90%). `GET /api/cron/outcomes` (Bearer `CRON_SECRET`, call hourly from any cron service); `/api/cron/daily` is the Vercel Cron job (tracker + alerts).
- `/pitch`: printable English one-pager with live numbers and a QR code to the deployment.
- `npm run scan:secrets` (scan files before publishing), `npm run check:keys` (show wallet addresses behind .env keys, warn on main wallet), `npm run cron -- outcomes|alerts|daily [url]`.
