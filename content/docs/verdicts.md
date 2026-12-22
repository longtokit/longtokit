---
title: How the risk check works
description: Verdicts, the risk score and where the data comes from.
---

Every check ends in one of three verdicts, a 0–100 score and a list of flags. The model is pure, deterministic TypeScript (`core/risk.ts`): the same inputs always give the same answer.

## The three verdicts

| Verdict | When | What an agent should do |
|---|---|---|
| `SAFE` | score ≤ 30, no blocking flag, and not a fresh thin pool | may trade within its own limits |
| `CAUTION` | score 31–60, or a pool younger than 72 hours with less than $50k liquidity | do not trade automatically; ask a person |
| `BLOCK` | score above 60, or any hard-block flag | never buy, approve or swap into it |

A fresh pool (under 72 hours) with thin liquidity (under $50k) is never `SAFE`, whatever else it shows.

## Hard-block flags

These flags mean `BLOCK` on their own, whatever the score:

- `HONEYPOT`: the token can be bought but not sold.
- `NO_SELLS`: nobody has managed to sell from the pool.
- `PERMANENT_DELEGATE`: a Token-2022 extension that lets one address move or burn anyone's tokens.
- `DEFAULT_FROZEN`: new token accounts start frozen.

The full list, with how much each flag adds to the score, is in [Risk flags](doc:risk-flags).

## Where the data comes from

| Source | What it gives |
|---|---|
| **CoinGecko onchain API** | price, deepest pool, liquidity, 24h volume, buys and sells, pool age, holders, top-10 holder share, GeckoTerminal score, honeypot status |
| **Solana mint account** (read over RPC) | mint authority, freeze authority, Token-2022 extensions: permanent delegate, transfer fee, transfer hook, default account state |
| **RugCheck** | a 0–100 risk score, its risk list and LP lock share |
| **Jupiter** | verified status, organic score, suspicious tag |

If the Solana RPC is down, LongToKit falls back to CoinGecko's own authority fields.

## Second opinion

On Solana, the result carries a second opinion in `snapshot.secondOpinion`: RugCheck's `scoreNormalised` (higher is riskier), its `risks[]` and `lpLockedPct`, and Jupiter's `isVerified`, `organicScore` and `isSus`. Strong signals become flags:

- `RUGCHECK_DANGER`: RugCheck says the token rugged, or scores it 80 or more.
- `JUP_SUSPICIOUS`: Jupiter tags it as suspicious.
- `NOT_VERIFIED_JUP`: not verified on Jupiter (weak on its own).

> [!TIP]
> If LongToKit and RugCheck disagree, treat the token as `CAUTION`.

## Is it accurate?

The weights are heuristic, so LongToKit keeps score in public. Every token Rug Radar sees is stored with its first verdict and checked again after 24 hours and 7 days. "Rugged" means liquidity fell by 90% or more, or the pool is gone. See [Accuracy stats](doc:stats).
