---
title: Accuracy stats
description: Live usage and an honest check of how often the verdicts were right.
---

The public stats page (app:/stats) shows two things: how LongToKit is used, and how often its verdicts held up.

## The accuracy tracker

Every token Rug Radar sees is stored with its first verdict, then checked again:

- after **24 hours**;
- after **7 days**.

A token counts as **rugged** when its liquidity fell by 90% or more, or its pool is gone. The table shows, for each first verdict, how many tokens rugged. A good model has few rugs among `SAFE` tokens and many among `BLOCK` tokens.

> [!NOTE]
> Slow bleeds are not counted as rugs, and early on the sample is small. The table is there so anyone can check the model, not to make a claim for it.

## Usage

Counts of token checks, unique `BLOCK` tokens and paid calls, split into:

- **Testnet / Devnet**: payments in test USDC (Solana devnet, Ethereum Sepolia), plus free usage while the server charges on testnets;
- **Mainnet**: payments in real USDC.

Usage that comes from challenges is shown separately from organic usage. Counts are anonymous. Integrations send an optional `x-longtokit-client` header (`mcp`, `sak` or `sdk`) so the page can count how many distinct integrations call it.
