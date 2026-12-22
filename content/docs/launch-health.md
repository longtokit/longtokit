---
title: Launch health
description: A live study of the newest Solana pools, grouped by launchpad.
---

Launch health (app:/insights) answers one question: of the tokens launching right now, how many could you actually get out of?

## What it shows

For every new pool CoinGecko sees on Solana (up to 100, usually the last minutes to hours), grouped by DEX or launchpad such as pump.fun, LetsBonk and Meteora:

- how many are **too thin to exit**: liquidity too low to sell a normal position;
- how many are **buy-only**: buys but no sells;
- how many have **already dumped**: a large price drop since launch.

At the top, one sentence sums up the snapshot, ready to share on X or LinkedIn.

## How to read it

Launch health is a snapshot of launch quality right now, not a long-term survival study. For what happens to tokens over 24 hours and 7 days, see [Accuracy stats](doc:stats).

The data comes from CoinGecko's `new_pools` endpoint and is cached for 5 minutes.
