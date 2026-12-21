# LongToKit: submission kit (Long Tail hackathon)

## Track

**AI Agents.** The main thing LongToKit delivers is a safety check that AI agents call before they buy (MCP tool, x402 paid API, Solana Agent Kit plugin). The hackathon FAQ says: "If the main thing you built is the agent, enter AI Agents." One project, one track: do not enter LongToKit in Analytics as well.

## Project name
LongToKit

## One-liner (≤ 140 chars)
Pre-trade safety for AI agents on Solana: CoinGecko onchain data + the token's mint account → SAFE / CAUTION / BLOCK before a swap.

## Short description (≈ 80 words)
AI agents now buy Solana tokens that launched minutes ago, and they cannot see a freeze authority, a Token-2022 permanent delegate or a pool where nobody can sell. LongToKit checks a token in about a second using CoinGecko onchain data, the mint account on Solana, RugCheck and Jupiter, and returns SAFE, CAUTION or BLOCK with reasons. Agents call it through MCP, a free API, or x402 for 0.01 USDC on Solana. Only SAFE tokens get a Jupiter quote, unsigned, for the agent's own wallet.

## How CoinGecko API is used (for the form)
Every verdict is built from CoinGecko onchain endpoints: token + top pools (price, liquidity, volume, buys/sells, pool age), token info (holders, top-10 share, GT score, honeypot, mint/freeze authority), new_pools and trending_pools (Rug Radar and the /insights launch-health study grouped by launchpad), pool trades. Ten of the 19 risk flags come straight from CoinGecko fields. Cached, rate-limit aware, attributed on every page.

## How Solana is used (for the form)
Reads each token's mint account onchain (mint/freeze authority and Token-2022 extensions: permanent delegate, transfer fee, transfer hook, default frozen). Phantom sign-in (Sign-In With Solana). x402 payments in USDC on Solana. Jupiter quote with an unsigned swap transaction for SAFE tokens only. Solana Agent Kit v2 plugin.

## Links
- Contact: use@longtokit.xyz · X: https://x.com/longtokit
- Website: https://longtokit.xyz
- Live app: https://app.longtokit.xyz
- API: https://api.longtokit.xyz
- Repo: https://github.com/longtokit/longtokit
- Video: `https://…`

## Demo video script (2:50)

| Time | Screen | Say |
|---|---|---|
| 0:00–0:15 | `/insights` headline card | "Right now, of the last 100 new Solana pools, only X% look tradable. AI agents are buying these." |
| 0:15–0:35 | `/insights` table by launchpad | "Grouped by launchpad, from CoinGecko's new_pools. Thin liquidity, buys with zero sells, already dumped." |
| 0:35–1:05 | Claude Desktop with the LongToKit MCP: "Is <red mint> safe to buy?" | "The agent calls check_token. BLOCK: freeze authority, no sells, pool 20 minutes old." |
| 1:05–1:30 | Same chat: "Buy 5 USDC of BONK" → `safe_swap_quote` | "SAFE, so it gets a Jupiter quote and an unsigned transaction. LongToKit never signs." |
| 1:30–1:55 | Token page `/t/solana/<red mint>` | "Same verdict for humans: each flag explained. Mint account read straight from Solana, Token-2022 checks, RugCheck and Jupiter as a second opinion." |
| 1:55–2:20 | Terminal: `npm run agent:sol -- <mint>` | "An agent with no API key pays 0.01 USDC on Solana over x402 and gets the result. No SOL needed." |
| 2:20–2:40 | `/stats` accuracy table | "Every verdict is re-checked after 24 hours and 7 days. You can see how often SAFE was wrong." |
| 2:40–2:50 | README | "Open source, MIT, 27 tests. Data by CoinGecko." |

Before recording: use a real red token from `/insights` (do not use the synthetic sample tokens), and keep the CoinGecko attribution visible.

## Screenshots to take (save into `docs/screenshots/`)
1. `01-insights.png`: `/insights` on Solana, headline + table
2. `02-radar.png`: `/radar` on Solana
3. `03-token-block.png`: a BLOCK or CAUTION token page with flags
4. `04-agents.png`: Solana AI page (done: real screenshots are in docs/screenshots)

## Checklist
- [ ] Deploy (`npm run deploy:env && npm run deploy`), paste the link at the top of README
- [ ] `npm run scan:secrets`, then push to a **public** GitHub repo (check `git status` shows no `.env*`, `.data/`, `*.zip`, `node_modules/`)
- [ ] 4 screenshots into `docs/screenshots/`
- [ ] Video ≤ 3 min, public link, pasted in README
- [ ] Submit under **AI Agents**
