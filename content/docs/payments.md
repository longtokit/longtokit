---
title: Paying with x402
description: Pay per call in USDC on Solana or EVM. No account, no API key.
---

LongToKit's paid endpoints use [x402](https://x402.org), the HTTP 402 payment standard (version 2). Each call is paid on its own, in USDC, from the caller's wallet.

## How a paid call works

1. Call the paid endpoint.
2. The server answers **`402 Payment Required`**. The `PAYMENT-REQUIRED` header holds a base64 JSON object whose `accepts[]` lists one entry per accepted network: USDC on Solana (`solana:…`) and USDC on an EVM chain (`eip155:…`).
3. Pick an entry your wallet supports and sign the payment **locally**:
   - Solana: a partially signed SPL transfer. The facilitator is the fee payer, so the wallet needs **no SOL**.
   - EVM: an EIP-3009 authorization.
4. Call again with the `PAYMENT-SIGNATURE` header.
5. The server settles the payment and answers `200`, with the settlement transaction in the `PAYMENT-RESPONSE` header.

## With the official libraries

The [SDK](doc:sdk), the [MCP server](doc:mcp) and the [Solana Agent Kit plugin](doc:solana-agent-kit) do all of this for you. With plain `fetch`:

```ts
import { base58 } from "@scure/base";
import { createKeyPairSignerFromBytes } from "@solana/kit";
import { wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { registerExactSvmScheme } from "@x402/svm/exact/client";

const signer = await createKeyPairSignerFromBytes(base58.decode(process.env.SOLANA_AGENT_PRIVATE_KEY!));
const client = new x402Client();
registerExactSvmScheme(client, {
  signer,
  // pay only in USDC on Solana, and never more than 0.05 USDC (50,000 units)
  policies: [(_v, reqs) => reqs.filter((r) => r.network.startsWith("solana:") && Number(r.amount) <= 50_000)],
});

const res = await wrapFetchWithPayment(fetch, client)(`https://api.longtokit.xyz/api/risk/solana/${mint}`);
const { risk } = await res.json();
if (risk.verdict !== "SAFE") return; // do not trade
```

## Test USDC

On the testnet tier, payments use test USDC:

- **Solana devnet**: https://faucet.circle.com, choose Solana Devnet. Mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`.
- **Base Sepolia, Ethereum Sepolia**: the same faucet, choose the network.

## Always cap the price

Never let an agent pay whatever a server asks. Set `MAX_USDC_PER_CALL` (the libraries default to 0.05), or filter `accepts[]` yourself as above. LongToKit's real prices are 0.005–0.02 USDC.
