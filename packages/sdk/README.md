# @longtokit/sdk

Rug-risk checks for Solana and Base tokens, made for AI agents: ask before you buy, get `SAFE`, `CAUTION` or `BLOCK` with the reasons. Built on CoinGecko onchain data and the token's own Solana mint account.

```bash
npm i @longtokit/sdk
```

```ts
import { createLongToKitClient } from "@longtokit/sdk";

const ltk = await createLongToKitClient({
  api: "https://api.longtokit.xyz",
  solanaSecret: process.env.SOLANA_AGENT_PRIVATE_KEY, // optional: pays 0.01 USDC per check via x402
});
const v = await ltk.checkToken("solana", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");
if (!v.safe) throw new Error(`${v.symbol}: ${v.verdict}`);
```

- No key: the free, rate-limited endpoint (same model).
- `solanaSecret` (base58 keypair) pays USDC on Solana; `evmPrivateKey` pays USDC on Base. Keys never leave your process: x402 only sends a signed transfer for the exact price.
- `LONGTOKIT_TIER`: `testnet` (default, devnet / Sepolia test USDC), `solana-mainnet`, `base-mainnet`.

Not financial advice: a verdict is a risk signal, not a guarantee. Data provided by CoinGecko. MIT.
