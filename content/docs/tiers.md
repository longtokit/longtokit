---
title: Tiers and prices
description: The same services on testnet and mainnet, paid in test or real USDC.
---

Every paid service exists in three tiers. Same handler, same price, same JSON; only the URL prefix and the payment network change.

| Tier | URL prefix | Paid in | SDK `tier` |
|---|---|---|---|
| **Testnet** | `/api/...` | test USDC: Solana devnet, Base Sepolia or Ethereum Sepolia | `testnet` |
| **Solana mainnet** | `/api/mainnet/solana/...` | real USDC on Solana | `solana-mainnet` |
| **Base mainnet** | `/api/mainnet/base/...` | real USDC on Base | `base-mainnet` |

Start on testnet, check that your agent works, then switch the tier. With the SDK or MCP server that is one setting: `LONGTOKIT_TIER=solana-mainnet`.

## Prices

| Service | Path (testnet) | Price |
|---|---|---|
| Risk check | `/api/risk/{network}/{address}` | 0.01 USDC |
| Safe swap quote | `/api/solana/quote` | 0.01 USDC |
| Price sanity check (EVM) | `/api/sanity/{network}/{address}` | 0.005 USDC |
| Fair airdrop (EVM) | `/api/airdrop/{network}/{address}` | 0.02 USDC |

Free endpoints stay free on every tier. See [HTTP API](doc:http-api).

## Who settles the payments

- **Testnet**: the public x402.org facilitator.
- **Mainnet**: the Coinbase CDP facilitator. The first 1,000 settlements a month are free for LongToKit, which is why [Rug Duel](doc:rug-duel) caps agent teams at 8 a month.

On Solana the facilitator pays the network fee, so a payer wallet needs USDC only, no SOL.

> [!NOTE]
> A mainnet tier that the server has not configured (no payout wallet or facilitator) answers `503 not configured`. It never falls back to free.
