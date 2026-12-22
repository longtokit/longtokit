---
title: Security
description: What LongToKit can and cannot do with your money, and how to keep your agent safe.
---

## What LongToKit never does

- **Never holds keys.** Payments are signed in your own process; LongToKit only receives the signed payment.
- **Never signs or sends trades.** Swap transactions come back unsigned, for your wallet to sign.
- **Never asks for a private key.** If anything claiming to be LongToKit asks for one, it is not us.

## Keep your agent safe

- **Use a separate payer wallet** with a few USDC. Never your main wallet.
- **Cap every payment** with `MAX_USDC_PER_CALL` (default 0.05). Real prices are 0.005–0.02 USDC.
- **Keep keys out of git.** Put them in `.env` or `agent.env` and add those files to `.gitignore`.
- **Don't show keys on screen** in demo videos or screenshots.
- **Treat `CAUTION` as no** unless a person approves.

## A verdict is not a guarantee

LongToKit is automated analysis of public data, not financial advice. A `SAFE` verdict lowers the risk of a rug; it does not remove it. The [accuracy stats](doc:stats) show how often `SAFE` tokens still rugged.

## Report a problem

Email use@longtokit.xyz. Please don't post security issues in public before we have had a chance to fix them.
