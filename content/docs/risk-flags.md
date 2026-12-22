---
title: Risk flags
description: Every flag LongToKit can raise, what it means and how much it adds to the score.
---

The score is the sum of the weights of the flags raised, capped at 100. Some flags block on their own, whatever the score. See [How the risk check works](doc:verdicts) for how the score becomes a verdict.

## Market and holders (CoinGecko data)

| Flag | Raised when | Weight |
|---|---|---:|
| `HONEYPOT` | the token can be bought but not sold | 70, **hard block** |
| `NO_SELLS` | nobody has managed to sell from the pool | 35, **hard block** |
| `LOW_LIQUIDITY` | liquidity of the deepest pool is under $50,000 | 20 |
| `WHALE_CONCENTRATION` | the top 10 holders own more than 50% | 15 |
| `LOW_GT_SCORE` | GeckoTerminal trust score under 40 | 15 |
| `PRICE_CRASH` | price fell 50% or more | 15 |
| `NEW_POOL` | the pool is younger than 72 hours | 10 |
| `FEW_HOLDERS` | fewer than 200 holders | 10 |
| `WASH_TRADING` | 24h volume is more than 10× liquidity | 10 |
| `HONEYPOT_UNKNOWN` | honeypot status could not be read | 5 |
| `MINT_AUTHORITY` | someone can still mint more supply | 15 |

## Solana mint account

| Flag | Raised when | Weight |
|---|---|---:|
| `PERMANENT_DELEGATE` | Token-2022: one address can move or burn anyone's tokens | 70, **hard block** |
| `DEFAULT_FROZEN` | Token-2022: new token accounts start frozen | 70, **hard block** |
| `FREEZE_AUTHORITY` | the issuer can freeze holders' accounts (Solana's honeypot switch) | 40 |
| `TRANSFER_FEE_HIGH` | Token-2022 transfer fee of 5% or more | 35 |
| `TRANSFER_HOOK` | an issuer program runs on every transfer | 25 |

## Second opinion (Solana)

| Flag | Raised when | Weight |
|---|---|---:|
| `JUP_SUSPICIOUS` | Jupiter tags the token as suspicious | 40 |
| `RUGCHECK_DANGER` | RugCheck says it rugged, or scores it 80 or more | 30 |
| `NOT_VERIFIED_JUP` | not verified on Jupiter (weak on its own) | 5 |

## The fresh-and-thin rule

A token with both `NEW_POOL` and `LOW_LIQUIDITY` is never `SAFE`, whatever its score: at best it is `CAUTION`.
