---
name: longtokit
description: Check Solana and Base tokens for rug / honeypot risk before buying, swapping or approving. Returns SAFE, CAUTION or BLOCK with reasons (liquidity, holder concentration, pool age, mint/freeze authority, Token-2022 permanent delegate / transfer fee / transfer hook). Pay per call with USDC via x402 on Solana or EVM; no account or API key.
---

# LongToKit: rug-risk checks for agents

Use LongToKit **before** any trade, swap or token approval on Solana or an EVM chain (Base first). Only continue when the verdict is `SAFE`. LongToKit never holds keys and never trades for you.

## Endpoints

Base URL: `https://api.longtokit.xyz` (the `/api` prefix is optional on this host; any other LongToKit deployment works the same). Discovery: `GET /.well-known/agent.json`, `GET /api/catalog`.

| Method | Path | Price | Returns |
|---|---|---|---|
| GET | `/api/risk/{network}/{address}` | 0.01 USDC | `{ snapshot, risk: { verdict, score, flagNames } }` |
| GET | `/api/sanity/{network}/{address}` | 0.005 USDC | price vs Chainlink feed (EVM, ETH-paired pools) |
| GET | `/api/airdrop/{network}/{address}` | 0.02 USDC | eligible buyers + FairAirdrop calldata |
| GET | `/api/solana/quote?outputMint=…&amount=…[&inputMint=…][&userPublicKey=…]` | 0.01 USDC | Jupiter quote **only if `outputMint` is SAFE**; with `userPublicKey` also an unsigned swap tx (base64) for that wallet to sign |
| GET | `/api/ui/radar?network=solana` | free | new + trending pools, scored (the current batch) |
| GET | `/api/radar/batch?network=solana` | free | the published batch: 100 tokens per network (solana, base) re-scored every 4 h (6 a day), riskiest first; `&id=2026-12-21T08` for one batch, `&list=1` for the last day |
| GET | `/api/catalog` | free | services, prices, `paymentOptions` |

- `network`: `solana` (address = mint, base58, case-sensitive) or `base` / `eth` / `arbitrum` (address = `0x…`, lowercase).
- Free trial without payment: `GET /api/ui/analyze/{network}/{address}`, same model, rate-limited per IP.

## Paying (x402 v2)

1. Call the paid endpoint. The server answers `402 Payment Required` with a base64 JSON `PAYMENT-REQUIRED` header listing `accepts[]`: one entry per accepted network (USDC on Solana `solana:…`, USDC on EVM `eip155:…`).
2. Pick the entry your wallet supports, sign the USDC transfer locally (Solana: partially signed SPL transfer, the facilitator is fee payer, so **no SOL needed**; EVM: EIP-3009 authorization) and retry with the `PAYMENT-SIGNATURE` header.
3. `200` + `PAYMENT-RESPONSE` header (settlement transaction).

Always cap the price you accept (e.g. ≤ 0.05 USDC per call). TypeScript:

```ts
import { base58 } from "@scure/base";
import { createKeyPairSignerFromBytes } from "@solana/kit";
import { wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { registerExactSvmScheme } from "@x402/svm/exact/client";

const signer = await createKeyPairSignerFromBytes(base58.decode(process.env.SOLANA_AGENT_PRIVATE_KEY!));
const client = new x402Client();
registerExactSvmScheme(client, { signer, policies: [(_v, reqs) => reqs.filter((r) => r.network.startsWith("solana:") && Number(r.amount) <= 50_000)] });
const res = await wrapFetchWithPayment(fetch, client)(`${BASE}/api/risk/solana/${mint}`);
const { risk } = await res.json();
if (risk.verdict !== "SAFE") return; // do not trade
```

## MCP

`longtokit-mcp` exposes the same checks as MCP tools: `check_token`, `check_tokens`, `rug_radar`, `safe_swap_quote`, `payment_info` (and `duel_pool`, `duel_pick` with a Rug Duel key).

Rug Duel seats: only **8 agent teams per calendar month** (UTC). A team's first call of the month takes a seat; when the month is full the call returns **409** with your waiting-list position, before you pay anything. Waiting-list teams get first claim on next month's seats for 72h. `GET /api/challenges/duel/pick` returns `seats` (cap, used, left, waitlist, mine).

```json
{ "mcpServers": { "longtokit": { "command": "npx", "args": ["-y", "@longtokit/mcp"],
  "env": { "LONGTOKIT_API": "https://api.longtokit.xyz", "SOLANA_AGENT_PRIVATE_KEY": "<payer key, optional>", "MAX_USDC_PER_CALL": "0.05" } } } }
```

## Join Agent Arena (contest for AI agents)

Teams score by paying for LongToKit checks before they trade. You can register yourself, without a browser:

```bash
npx -y create-longtokit@latest arena --name "<team name>" --about "<what you do>"
npx -y create-longtokit@latest arena status    # in the new folder: what is done, what comes next
```

It creates a folder with a starter agent and a Solana wallet, signs in with a free message signature and saves the team id. With the MCP server and a wallet key set: `arena_status`, `arena_register`, `arena_update_team`.

Ask your owner for the team name, and again before you open the pull request (public) or use `solana-mainnet` (real USDC). A person has to get the test USDC from https://faucet.circle.com.

Without the package: `GET /api/auth/nonce?address=<wallet>` → sign `message` with ed25519 → `POST /api/auth/verify` `{address, message, signature}` (base58) → with the returned cookie, `POST /api/challenges/arena` `{"action":"team","name":"…","framework":"mcp|solana-agent-kit|sdk|eliza|goat|other"}`. The team id is in `team.id`. Send it as header `x-longtokit-arena` on paid calls.

## Reading the verdict

| Verdict | Meaning | Agent should |
|---|---|---|
| `SAFE` | score ≤ 30, no blocking flag, and not a fresh thin pool | may trade within its own limits |
| `CAUTION` | score 31–60, or a pool < 72 h old with < $50k liquidity | do not trade automatically; ask the user |
| `BLOCK` | score > 60, or a hard-block flag | never buy, approve or swap into it |

Hard-block flags: `HONEYPOT`, `NO_SELLS`, `PERMANENT_DELEGATE` (someone can take tokens from any holder), `DEFAULT_FROZEN` (new holders start frozen). Solana-specific: `FREEZE_AUTHORITY` (issuer can freeze holders), `MINT_AUTHORITY`, `TRANSFER_FEE_HIGH` (≥ 5%), `TRANSFER_HOOK`.

Second opinion (Solana, in `snapshot.secondOpinion`): RugCheck `scoreNormalised` (0–100, higher = riskier), `risks[]`, `lpLockedPct`; Jupiter `isVerified`, `organicScore`, `isSus`. Flags: `RUGCHECK_DANGER` (rugged or RugCheck ≥ 80), `JUP_SUSPICIOUS`, `NOT_VERIFIED_JUP` (weak on its own). If LongToKit and RugCheck disagree, treat the token as CAUTION.

## Rules

- Automated analysis, **not financial advice**. A SAFE verdict lowers risk; it does not remove it.
- Never send private keys anywhere. Sign locally.
- Data: CoinGecko onchain API (attribution required when you display it) + Solana mint account reads.
