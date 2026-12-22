// Rug Hunter Weekly: storage + settlement. Reuses the accuracy tracker (lib/server/outcomes.ts):
// the pick pool is the tracker's own list of first sightings, and the tracker's 7-day check scores each pick.
//
// Keys
//   rh:picks:{week}:{wallet}  Pick[]            (max 20)
//   rh:players:{week}         set of wallets
//   rh:open                   set of "{week}|{wallet}" with unsettled picks
//   rh:board:{week}           { [wallet]: Summary }   (rewritten when that wallet's picks change)
//   rh:stats                  counters (picks, settled, beats)
import "server-only";
import { RH, rankBoard, scorePick, summarize, weekBounds, weekId, type Call, type Pick, type Summary } from "@/core/rug-hunter";
import { recordRadar, type Tracked } from "./outcomes";
import { radar } from "./data";
import { get, hgetall, hincr, listAll, sadd, set, smembers, srem } from "./store";

const H = 3600_000;
const MIN_LIQ = Number(process.env.RUG_HUNTER_MIN_LIQ_USD ?? 2000) || 0;
const day = (t: number) => new Date(t).toISOString().slice(0, 10);
const picksKey = (w: string, a: string) => `rh:picks:${w}:${a}`;
const boardKey = (w: string) => `rh:board:${w}`;

export type PoolToken = {
  network: string;
  address: string;
  symbol: string;
  kind: string;
  verdict: string;
  score: number;
  flags: string[];
  liq0: number;
  seenAt: number;
  closesAt: number;
};

/**
 * Tokens that can be picked now: first seen by the tracker < 24h ago with enough liquidity.
 * The tracker is fed by cron; if no scan ran in the last 30 min we scan once here so the game is never empty.
 */
let poolCache: { at: number; rows: PoolToken[] } | null = null;
export async function pool(): Promise<PoolToken[]> {
  if (poolCache && Date.now() - poolCache.at < 90_000) return poolCache.rows;
  // Preferred: the published Rug Radar batches of the last 24 h (6 batches x 100 tokens), so players,
  // devs and agents all pick from the same tokens. A few store reads instead of one per token.
  const fromBatches = await batchPool().catch(() => null);
  if (fromBatches) {
    poolCache = { at: Date.now(), rows: fromBatches };
    return fromBatches;
  }
  if (!(await get<number>("rh:scan"))) {
    await set("rh:scan", Date.now(), 30 * 60);
    // never hold the page for long: a cold serverless start with an empty store would otherwise scan until the platform times out
    const scans = await Promise.race([
      Promise.allSettled(["solana", "base"].map((n) => radar(n))),
      new Promise<PromiseSettledResult<Awaited<ReturnType<typeof radar>>>[]>((ok) => setTimeout(() => ok([]), 12_000)),
    ]);
    for (const s of scans) if (s.status === "fulfilled" && s.value.rows.length) await recordRadar(s.value.rows).catch(() => undefined);
  }
  const now = Date.now();
  const keys = [...(await listAll(`trk:idx:${day(now - 24 * H)}`)), ...(await listAll(`trk:idx:${day(now)}`))];
  const rows: PoolToken[] = [];
  for (const k of keys.reverse()) {
    const r = await get<Tracked>(k);
    if (!r || now - r.t >= RH.pickWindowH * H || r.liq < MIN_LIQ) continue;
    rows.push({ network: r.network, address: r.address, symbol: r.symbol, kind: r.kind, verdict: r.verdict, score: r.score, flags: r.flags, liq0: r.liq, seenAt: r.t, closesAt: r.t + RH.pickWindowH * H });
  }
  poolCache = { at: Date.now(), rows };
  return rows;
}

async function batchPool(): Promise<PoolToken[] | null> {
  const { BATCH_NETWORKS, recentBatches } = await import("./batch");
  const now = Date.now();
  const byToken = new Map<string, PoolToken>();
  let any = false;
  for (const n of BATCH_NETWORKS) {
    const batches = await recentBatches(n);
    // oldest first, so a token keeps its first sighting (when its pick window opened)
    for (const b of [...batches].reverse()) {
      if (!b.finishedAt || now - b.startedAt >= RH.pickWindowH * H) continue;
      any = true;
      for (const r of b.rows) {
        const key = `${r.network}:${r.address}`;
        if (byToken.has(key) || r.liquidityUsd < MIN_LIQ) continue;
        byToken.set(key, { network: r.network, address: r.address, symbol: r.symbol, kind: r.kind, verdict: r.verdict, score: r.score, flags: r.flags, liq0: r.liquidityUsd, seenAt: b.startedAt, closesAt: b.startedAt + RH.pickWindowH * H });
      }
    }
  }
  return any ? [...byToken.values()].sort((a, b) => b.seenAt - a.seenAt || b.score - a.score) : null;
}

export class GameError extends Error {
  constructor(msg: string, public status = 400) {
    super(msg);
  }
}

async function writeBoard(week: string, wallet: string, picks: Pick[]) {
  const b = (await get<Record<string, Summary>>(boardKey(week))) ?? {};
  b[wallet] = summarize(picks);
  await set(boardKey(week), b, 120 * 24 * 3600);
}

/** Lock in a call. One call per token per wallet; cannot be changed. */
export async function makePick(wallet: string, network: string, address: string, call: Call): Promise<Pick> {
  if (call !== "RUG" && call !== "LIVE") throw new GameError("call must be RUG or LIVE");
  const rec = await get<Tracked>(`trk:${network}:${address}`);
  if (!rec) throw new GameError("this token is not in the Rug Hunter pool");
  const now = Date.now();
  if (now - rec.t >= RH.pickWindowH * H) throw new GameError("picking closed for this token (first seen more than 24h ago)");
  if (rec.liq < MIN_LIQ) throw new GameError("liquidity too low for the game");
  const week = weekId(now);
  const picks = (await get<Pick[]>(picksKey(week, wallet))) ?? [];
  if (picks.some((p) => p.network === network && p.address === address)) throw new GameError("you already called this token", 409);
  if (picks.length >= RH.maxPicksPerWeek) throw new GameError(`weekly limit reached (${RH.maxPicksPerWeek} picks)`, 429);
  const pick: Pick = { network, address, symbol: rec.symbol, call, verdict: rec.verdict, score: rec.score, liq0: rec.liq, seenAt: rec.t, at: now };
  picks.push(pick);
  await set(picksKey(week, wallet), picks, 120 * 24 * 3600);
  await sadd(`rh:players:${week}`, wallet);
  if (await sadd("rh:players:all", wallet)) await hincr("rh:stats", { players: 1 }).catch(() => undefined);
  await sadd("rh:open", `${week}|${wallet}`);
  await writeBoard(week, wallet, picks);
  await hincr("rh:stats", { picks: 1, [`${call}`]: 1 }).catch(() => undefined);
  return pick;
}

export async function myPicks(wallet: string, week: string): Promise<Pick[]> {
  return (await get<Pick[]>(picksKey(week, wallet))) ?? [];
}

export async function board(week: string, limit = 50) {
  const b = (await get<Record<string, Summary>>(boardKey(week))) ?? {};
  const rows = rankBoard(Object.entries(b).map(([wallet, s]) => ({ wallet, ...s })));
  return { week, players: rows.length, rows: rows.slice(0, limit), all: rows };
}

/** Settle picks whose token got its 7-day check. Called from the cron run after the tracker. */
export async function settle(deadlineMs = 10_000) {
  const t0 = Date.now();
  let settled = 0;
  const open = await smembers("rh:open");
  for (const entry of open) {
    if (Date.now() - t0 > deadlineMs) break;
    const [week, wallet] = entry.split("|");
    const picks = (await get<Pick[]>(picksKey(week, wallet))) ?? [];
    let changed = false;
    for (const p of picks) {
      if (p.result) continue;
      const rec = await get<Tracked>(`trk:${p.network}:${p.address}`);
      if (rec?.d7) {
        const o = scorePick(p.call, p.verdict, rec.d7.rugged);
        p.result = { rugged: rec.d7.rugged, drop: rec.d7.drop, ...o, at: Date.now() };
        changed = true;
        settled++;
        await hincr("rh:stats", { settled: 1, beats: o.beat ? 1 : 0 }).catch(() => undefined);
      } else if (!rec || Date.now() - p.seenAt > RH.voidAfterDays * 24 * H) {
        p.result = { void: true, at: Date.now() };
        changed = true;
      }
    }
    if (changed) {
      await set(picksKey(week, wallet), picks, 120 * 24 * 3600);
      await writeBoard(week, wallet, picks);
    }
    if (picks.every((p) => p.result)) await srem("rh:open", entry);
  }
  return { open: open.length, settled };
}

export async function gameState(wallet: string | null, week?: string) {
  const now = Date.now();
  const current = weekId(now);
  const w = week && /^\d{4}-W\d{2}$/.test(week) ? week : current;
  const prev = weekId(weekBounds(now).start - 1);
  const prev2 = weekId(weekBounds(now).start - 7 * 864e5 - 1);
  const [tokens, b, mine, stats] = await Promise.all([pool(), board(w), wallet ? myPicks(wallet, w) : Promise.resolve([] as Pick[]), hgetall("rh:stats").catch(() => ({}))]);
  const me = wallet ? { wallet, picks: mine, summary: summarize(mine), rank: b.all.findIndex((r) => r.wallet === wallet) + 1 || null, picksLeft: w === current ? RH.maxPicksPerWeek - mine.length : 0 } : null;
  return {
    week: w,
    current,
    weeks: [current, prev, prev2],
    weekEndsAt: weekBounds(now).end,
    rules: RH,
    minLiquidityUsd: MIN_LIQ,
    pool: tokens,
    batch: await import("./batch").then(async (m) => { const b = await m.latestBatch("solana"); return b ? m.meta(b) : null; }).catch(() => null),
    board: { players: b.players, rows: b.rows },
    me,
    stats,
  };
}
