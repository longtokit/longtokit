// The published Rug Radar batch, for players, devs and agents (free, rate limited).
//   GET /api/radar/batch?network=solana            latest batch, riskiest first
//   GET /api/radar/batch?network=solana&id=2026-12-21T08   one batch by id
//   GET /api/radar/batch?network=solana&list=1     ids of the last day's batches
import { NextRequest } from "next/server";
import { json } from "@/lib/server/x402";
import { HttpError } from "@/lib/server/data";
import { BATCH_HOURS, BATCH_SIZE, batchById, latestBatch, meta, recentBatches } from "@/lib/server/batch";

export const dynamic = "force-dynamic";
export const GET = json(async (req: NextRequest) => {
  const u = new URL(req.url);
  const network = u.searchParams.get("network") ?? "solana";
  if (network !== "solana" && network !== "base") throw new HttpError(400, "network must be solana or base");
  if (u.searchParams.get("list")) {
    const bs = await recentBatches(network);
    return { network, every: `${BATCH_HOURS}h`, size: BATCH_SIZE, batches: bs.map(meta) };
  }
  const id = u.searchParams.get("id");
  const b = id ? await batchById(network, id) : await latestBatch(network);
  if (!b) throw new HttpError(404, id ? `no finished batch ${id}` : "no batch published yet: the first one runs at the next 4-hour slot");
  const rows = [...b.rows].sort((x, y) => y.score - x.score);
  return { network, batch: meta(b), rows };
});
