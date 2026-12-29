# __NAME__

| | |
|---|---|
| Team id | `__TEAM_ID__` |
| Built with | __FRAMEWORK__ |
| Demo | |
| Contact | |

## What the agent does
__ABOUT__

## How it decides
- **New tokens:** Rug Radar (`radar`), new Solana pools only.
- **LongToKit call:** `safeSwapQuote`, before every buy.
- **`SAFE`:** prints the Jupiter quote. **`CAUTION` or `BLOCK`:** no quote, the token is skipped.

## Run it
```bash
npm install
cp agent.env.example agent.env   # set LONGTOKIT_CLIENT_ID and the agent wallet key
npm run agent
```

| Variable | Meaning |
|---|---|
| `LONGTOKIT_CLIENT_ID` | Team id |
| `LONGTOKIT_TIER` | `testnet` (free test USDC) or `solana-mainnet` (real USDC) |
| `SOLANA_AGENT_PRIVATE_KEY` | Agent wallet (low balance, never committed) |
| `MAX_USDC_PER_CALL` | Spending cap per call |
| `MAX_CALLS` | Paid calls per run |

## What is new
_Describe what you built that others did not: strategy, signals, UI, risk handling. The judges read this part._
