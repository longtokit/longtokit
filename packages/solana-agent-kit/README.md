# @longtokit/solana-agent-kit

Solana Agent Kit v2 plugin: check a token's rug risk with LongToKit before the agent swaps it.

```bash
npm i @longtokit/solana-agent-kit
```

```ts
import { SolanaAgentKit } from "solana-agent-kit";
import TokenPlugin from "@solana-agent-kit/plugin-token";
import { createLongToKitPlugin } from "@longtokit/solana-agent-kit";

const agent = new SolanaAgentKit(wallet, RPC_URL, {})
  .use(TokenPlugin)
  .use(createLongToKitPlugin({ api: "https://api.longtokit.xyz", solanaSecret: process.env.SOLANA_AGENT_PRIVATE_KEY }));

await agent.methods.longtokitAssertSafe(mint); // throws TokenNotSafeError unless SAFE
```

No dependency on `solana-agent-kit` itself: the plugin also works with any framework that takes `{ name, description, schema, handler }` tools.

Not financial advice. Data provided by CoinGecko. MIT.
