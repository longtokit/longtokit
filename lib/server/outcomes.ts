// Accuracy tracker v0: remember the first verdict Rug Radar gave each token, then re-check it after 24h and 7d.
// "Rugged" = liquidity fell by >= 90% (or the pool is gone). Simple on purpose, see docs/v1-sol/05.
//
// Redis budget (Upstash free tier = 500K commands/month): each token is read and written once per check,
// per-day cursors avoid re-reading records, and the summary is a running counter (1 HGETALL to show it).
import "server-only";
import { get, hgetall, hincr, listAll, listPush, set, setNx } from "./store";
import type { RadarRow } from "./data";

export type Tracked = {
  network: string;
  address: string;
  symbol: string;
  kind: string;
  verdict: string;
  score: number;
  flags: string[];
  liq: number;
  t: number;
  d1?: Check;
  d7?: Check;
};
type Check = { liq: number; drop: number; rugged: boolean; at: number };

export const RUG_DROP = 0.9;
const H = 3600_000;
const key = (n: string, a: string) => `trk:${n}:${a}`;
const day = (t: number) => new Date(t).toISOString().slice(0, 10);
const idx = (d: string) => `trk:idx:${d}`;
const ACC = "trk:acc";

/** Called after every fresh radar scan (fire-and-forget). Only the first sighting counts. */
export async function recordRadar(rows: RadarRow[]) {
  const now = Date.now();
  for (const r of rows) {
    const rec: Tracked = { network: r.network, address: r.address, symbol: r.symbol, kind: r.kind, verdict: r.verdict, score: r.score, flags: r.flags, liq: r.liquidityUsd, t: now };
    if (await setNx(key(r.network, r.address), rec)) {
      await listPush(idx(day(now)), key(r.network, r.address));
      await hincr(ACC, { tracked: 1, [`${r.verdict}|tracked`]: 1 });
    }
  }
}

/**
 * Re-check due tokens. Lists are in time order, so a per-day cursor marks how far each check (d1 / d7) got;
 * we stop at the first record that is not old enough yet.
 */
export async function checkOutcomes(liquidityOf: (network: string, address: string) => Promise<number>, opts: { max?: number; deadlineMs?: number } = {}) {
  const max = opts.max ?? 80;
  const t0 = Date.now();
  let checked = 0;
  const plan: { slot: "d1" | "d7"; ageH: number; daysBack: number[] }[] = [
    { slot: "d1", ageH: 24, daysBack: [3, 2, 1] },
    { slot: "d7", ageH: 24 * 7, daysBack: [10, 9, 8, 7] },
  ];
  for (const p of plan) {
    for (const back of p.daysBack) {
      const d = day(Date.now() - back * 24 * H);
      const curKey = `trk:cur:${p.slot}:${d}`;
      let cur = (await get<number>(curKey)) ?? 0;
      const keys = await listAll(idx(d));
      if (cur >= keys.length) continue;
      const start = cur;
      for (; cur < keys.length; cur++) {
        if (checked >= max || Date.now() - t0 > (opts.deadlineMs ?? 25_000)) break;
        const r = await get<Tracked>(keys[cur]);
        if (!r) continue;
        if (Date.now() - r.t < p.ageH * H) break; // the rest of this list is younger
        let liq = 0;
        try {
          liq = await liquidityOf(r.network, r.address);
        } catch {
          liq = 0; // pool / token no longer resolvable
        }
        const drop = r.liq > 0 ? Math.max(0, 1 - liq / r.liq) : 0;
        const c: Check = { liq, drop: Math.round(drop * 1000) / 1000, rugged: drop >= RUG_DROP, at: Date.now() };
        r[p.slot] = c;
        await set(keys[cur], r);
        const n = p.slot === "d1" ? "1" : "7";
        await hincr(ACC, { [`${r.verdict}|n${n}`]: 1, [`${r.verdict}|rug${n}`]: c.rugged ? 1 : 0 });
        checked++;
      }
      if (cur !== start) await set(curKey, cur, 40 * 24 * 3600);
    }
  }
  return { checked };
}

export type AccuracyRow = { verdict: string; tracked: number; n1: number; rug1: number; n7: number; rug7: number };
/** Running totals since the tracker started (one HGETALL). */
export async function readSummary() {
  const h = await hgetall(ACC);
  if (!h.tracked) return null;
  const rows: AccuracyRow[] = ["BLOCK", "CAUTION", "SAFE"].map((v) => ({
    verdict: v,
    tracked: h[`${v}|tracked`] ?? 0,
    n1: h[`${v}|n1`] ?? 0,
    rug1: h[`${v}|rug1`] ?? 0,
    n7: h[`${v}|n7`] ?? 0,
    rug7: h[`${v}|rug7`] ?? 0,
  }));
  return { tracked: h.tracked, rows, rugRule: `liquidity drop >= ${RUG_DROP * 100}%`, at: Date.now() };
}
