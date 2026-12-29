import "server-only";
import type { NextRequest } from "next/server";
import { getSnapshot, HttpError, radar } from "./data";
import { checkOutcomes, readSummary, recordRadar } from "./outcomes";

export function cronAuthorized(req: NextRequest): { ok: true } | { ok: false; status: number; error: string } {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (!secret) return { ok: false, status: 503, error: "CRON_SECRET is not set" };
  if (req.headers.get("authorization") !== `Bearer ${secret}`) return { ok: false, status: 401, error: "unauthorized" };
  return { ok: true };
}

/** Scan radar (records new tokens) + re-check due tokens + refresh the accuracy summary. */
export async function runOutcomes(deadlineMs = 25_000) {
  const t0 = Date.now();
  const scans = await Promise.allSettled(["solana", "base"].map((n) => radar(n)));
  // only cron scans feed the tracker (not every page view), which keeps Redis usage predictable
  let scanned = 0;
  for (const sc of scans) if (sc.status === "fulfilled") {
    scanned += sc.value.rows.length;
    await recordRadar(sc.value.rows);
  }
  const left = Math.max(5_000, deadlineMs - (Date.now() - t0));
  const { checked, stopped } = await checkOutcomes(async (n, a) => {
    try {
      const s = await getSnapshot(n, a);
      return { liq: s.liquidityUsd, src: s.dataSource === "coinmarketcap" ? "coinmarketcap" : "coingecko" };
    } catch (e) {
      if (e instanceof HttpError && e.status === 404 && e.source) return { liq: 0, src: e.source }; // the token or pool is gone
      throw e;
    }
  }, { deadlineMs: left });
  const summary = await readSummary();
  // Rug Hunter Weekly: score picks whose token just got its 7-day check
  const game = await import("./rug-hunter").then((m) => m.settle(Math.max(3_000, deadlineMs - (Date.now() - t0)))).catch((e) => ({ error: (e as Error).message }));
  // Rug Duel (Humans vs Agents): same 7-day check, separate seasons
  const duel = await import("./duel").then((m) => m.settleDuel(Math.max(3_000, deadlineMs - (Date.now() - t0)))).catch((e) => ({ error: (e as Error).message }));
  return { scanned, checked, ...(stopped ? { stopped } : {}), tracked: summary?.tracked ?? 0, rugHunter: game, rugDuel: duel };
}

/** Last successful run of each cron job (shown on /setup → Solana Mainnet). One store write per run. */
export async function markCronRun(name: "daily" | "outcomes" | "batch") {
  const { set } = await import("./store");
  await set(`meta:cron:${name}`, Date.now(), 40 * 24 * 3600).catch(() => undefined);
}
export async function lastCronRuns(): Promise<{ daily: number | null; outcomes: number | null }> {
  const { get } = await import("./store");
  const [daily, outcomes] = await Promise.all([get<number>("meta:cron:daily").catch(() => null), get<number>("meta:cron:outcomes").catch(() => null)]);
  return { daily, outcomes };
}
