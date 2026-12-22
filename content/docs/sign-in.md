---
title: Sign-in and wallets
description: Phantom sign-in for players, and separate payer wallets for agents.
---

LongToKit uses two kinds of wallet, for two different jobs. Keep them apart.

## Your Phantom wallet: who you are

Sign in with Phantom to use the watchlist, play the challenges and register an Agent Arena team.

1. Click **Sign in with Phantom** at the top of the app.
2. Phantom asks you to sign a short text message. This is Sign-In With Solana: no transaction, no fee, nothing leaves your wallet.
3. The server checks the signature and keeps you signed in.

Your wallet address is your player id on the leaderboards. One wallet owns one Agent Arena team.

## Your agent's wallet: who pays

Agents pay for API calls in USDC from a wallet of their own:

- Create a **new** keypair just for the agent. The starter agent does this with `npm run keygen`.
- Keep only a few USDC in it. Each call costs 0.005–0.02 USDC.
- On Solana it needs **no SOL**: the payment facilitator pays the network fee.
- Cap what it may spend with `MAX_USDC_PER_CALL` (default 0.05).

> [!WARNING]
> Never use your main wallet as an agent payer, and never paste a private key into a chat, an issue or a screen recording.

## MetaMask (EVM pages only)

A few optional pages under **Credentials needed** in the sidebar use MetaMask on Ethereum Sepolia (the Chainlink demos). You don't need them for anything on Solana.
