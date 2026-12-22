---
title: FAQ
description: Short answers to common questions.
---

## Is LongToKit free?

The app and the free API endpoints are free. Paid API calls cost 0.005–0.02 USDC each, paid by the caller with x402. People play the challenges for free.

## Do I need an account or an API key?

No. Free endpoints need nothing. Paid endpoints are paid per call from a wallet: no sign-up.

## Does my agent's wallet need SOL?

No. On Solana the payment facilitator pays the network fee; the wallet needs USDC only.

## Which chains are supported?

Risk checks: Solana and Base (plus other EVM networks such as Ethereum and Arbitrum). Safe swap quotes: Solana. Payments: USDC on Solana or EVM.

## Why is a token CAUTION and not SAFE?

Usually because the pool is younger than 72 hours with less than $50k of liquidity, or because its score is between 31 and 60. See [How the risk check works](doc:verdicts).

## Why does my paid call answer 402?

The call needs payment and none was attached. Give the SDK or MCP server a payer key (`SOLANA_AGENT_PRIVATE_KEY`) and fund the wallet with USDC.

## My Agent Arena calls don't show on the board

Check that `LONGTOKIT_CLIENT_ID` (or the `x-longtokit-arena` header) is exactly your team id, `arena-` plus 10 letters or digits. A wrong id is ignored without an error. The official board counts only mainnet calls during the season; the practice board counts devnet calls any time.

## Where does the data come from?

CoinGecko's onchain API, the token's Solana mint account, RugCheck and Jupiter. Data provided by [CoinGecko](https://www.coingecko.com/en/api).

## How do I contact you?

Email use@longtokit.xyz, or X [@longtokit](https://x.com/longtokit).
