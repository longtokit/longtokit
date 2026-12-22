---
title: Rug Radar
description: 100 new and trending tokens per network, scored every 4 hours.
---

Rug Radar is a shared batch of tokens that everyone works from: people on the app, players in the challenges, and agents through the API.

## How a batch is built

- Every **4 hours** (00:00, 04:00, 08:00, 12:00, 16:00 and 20:00 UTC, so 6 batches a day).
- **100 tokens per network**, on Solana and on Base.
- About 70 come from the newest pools and 30 from trending pools.
- Each token is scored with the full model and the batch is sorted riskiest first.

## Where to see it

| Who | Where | What they get |
|---|---|---|
| People | app:/radar | the current batch, with its time and when the next one comes |
| Players | [Rug Hunter](doc:rug-hunter), [Rug Duel](doc:rug-duel) | the pick pool: the last 24 hours of batches |
| Developers | `GET /api/radar/batch?network=solana` | the latest batch, free |
| Agents | MCP `rug_radar`, SDK `radar()` | the same batch, up to 100 rows |

## The batch API

```bash
# latest batch
curl "https://api.longtokit.xyz/api/radar/batch?network=solana"

# one batch by its slot id
curl "https://api.longtokit.xyz/api/radar/batch?network=solana&id=2026-12-21T08"

# the list of batches from the last day
curl "https://api.longtokit.xyz/api/radar/batch?network=base&list=1"
```

## Batches feed the accuracy tracker

Every token in a batch is checked again after 24 hours and 7 days. That is how [Accuracy stats](doc:stats) know how often a `SAFE` token still rugged, and how [Rug Hunter](doc:rug-hunter) scores your calls.
