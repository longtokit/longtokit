# @longtokit/mcp

MCP server for LongToKit. Lets Claude, Cursor or any MCP client check a Solana or Base token for rug risk before trading.

Tools: `check_token`, `check_tokens`, `rug_radar`, `safe_swap_quote`, `payment_info`, plus `duel_pool` and `duel_pick` with a Rug Duel key.

Agent Arena: `arena_status` (what to do next), `arena_register`, `arena_update_team`. They sign in with `SOLANA_AGENT_PRIVATE_KEY`. Starting from zero: `npm create longtokit@latest arena`.

```json
{
  "mcpServers": {
    "longtokit": {
      "command": "npx",
      "args": ["-y", "@longtokit/mcp"],
      "env": { "LONGTOKIT_API": "https://api.longtokit.xyz" }
    }
  }
}
```

Optional env: `SOLANA_AGENT_PRIVATE_KEY` or `EVM_AGENT_PRIVATE_KEY` (pay per call via x402), `MAX_USDC_PER_CALL` (default 0.05), `LONGTOKIT_TIER` (`testnet` | `solana-mainnet` | `base-mainnet`), `LONGTOKIT_DUEL_KEY`.

Node 20+. Not financial advice. Data provided by CoinGecko. MIT.
