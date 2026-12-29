// Rug Radar batches: every RADAR_BATCH_HOURS (default 4 → 6 a day) score RADAR_BATCH_SIZE (default 100)
// long-tail tokens and publish them as one batch. Rug Radar, the challenges (their pick pool) and agents
// (GET /api/radar/batch, MCP rug_radar) all read the same batch, so everyone plays on the same tokens.
//
// A batch is built by GET /api/cron/batch (Bearer CRON_SECRET). Scoring 100 tokens can take longer than one
// serverless call, so each call works until its deadline, saves its progress and answers done:false;
// the caller (GitHub Actions, cron-job.org or `npm run batch`) calls again until done:true.
//
// Keys
//   batch:{network}:{id}     Batch (with candidates while it runs)        14 days
//   batch:{network}:latest   the last finished batch, without candidates  14 days
//   batch:{network}:ids      list of finished batch ids (oldest first)
import "server-only";
import { batchesPerDay, DEFAULT_BATCH_HOURS, DEFAULT_BATCH_SIZE, nextSlotAt, slotId, slotStart } from "@/core/batch";
import type { DiscoveredToken } from "@/core/coingecko-parse";
import { batchCandidates, HttpError, scoreDiscovered, type BatchMeta, type RadarRow } from "./data";
import { recordRadar } from "./outcomes";
import { del, get, listAll, listPush, set } from "./store";

const num = (v: string | undefined, d: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
export const BATCH_HOURS = Math.min(24, num(process.env.RADAR_BATCH_HOURS, DEFAULT_BATCH_HOURS));
export const BATCH_SIZE = Math.min(200, num(process.env.RADAR_BATCH_SIZE, DEFAULT_BATCH_SIZE));
export const BATCH_NETWORKS = (process.env.RADAR_BATCH_NETWORKS ?? "solana,base").split(",").map((s) => s.trim()).filter((s) => s === "solana" || s === "base");
const TTL = 14 * 24 * 3600;
const CHUNK = 6;

type Candidate = DiscoveredToken & { kind: "new" | "trending" };
export type Batch = {
  id: string;
  network: string;
  hours: number;
  startedAt: number;
  finishedAt: number | null;
  size: number;
  rows: RadarRow[];
  skipped: string[];
  candidates?: Candidate[];
  /** failed attempts per token while the batch runs */
  tries?: Record<string, number>;
};

/** Give up waiting for `p` after `ms` (the work itself goes on, its result is ignored). */
const within = <T>(p: Promise<T>, ms: number): Promise<T | "timeout"> => {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<"timeout">((r) => (timer = setTimeout(() => r("timeout"), Math.max(0, ms))))]).finally(() => clearTimeout(timer));
};

const k = (network: string, id: string) => `batch:${network}:${id}`;

export function meta(b: Batch): BatchMeta {
  const at = b.finishedAt ?? b.startedAt;
  return { id: b.id, at, nextAt: nextSlotAt(slotStart(b.startedAt, b.hours), b.hours), size: b.size, scored: b.rows.length, hours: b.hours, perDay: batchesPerDay(b.hours) };
}

/** Build (or continue) the batch of the current slot. Returns done:false when the deadline cut it short. */
export async function runBatch(network = "solana", opts: { deadlineMs?: number; force?: boolean } = {}) {
  const t0 = Date.now();
  const deadline = opts.deadlineMs ?? 45_000;
  const id = slotId(t0, BATCH_HOURS);
  let b = await get<Batch>(k(network, id));
  if (b?.finishedAt && !opts.force) return { network, id, done: true, already: true, scored: b.rows.length, of: b.size };
  if (!b || opts.force) {
    const candidates = await within(batchCandidates(network, BATCH_SIZE), deadline - (Date.now() - t0));
    if (candidates === "timeout") throw new Error("the data provider was too slow to list the candidates");
    if (!candidates.length) throw new Error("the data provider returned no candidates (rate limit or quota?)");
    b = { id, network, hours: BATCH_HOURS, startedAt: t0, finishedAt: null, size: candidates.length, rows: [], skipped: [], candidates };
    await set(k(network, id), b, TTL);
  }
  const done = new Set([...b.rows.map((r) => r.address), ...b.skipped]);
  const todo = (b.candidates ?? []).filter((c) => !done.has(c.address));
  const tries = (b.tries ??= {});
  let lastError: string | undefined;
  for (let i = 0; i < todo.length; i += CHUNK) {
    const leftMs = deadline - (Date.now() - t0);
    if (leftMs <= 0) break;
    const fresh: RadarRow[] = [];
    let closed = false; // results that arrive after the deadline are ignored: the next call redoes them
    const work = todo.slice(i, i + CHUNK).map((c) =>
      scoreDiscovered(network, c, c.kind).then(
        (row) => {
          if (!closed) fresh.push(row);
        },
        (e) => {
          if (closed) return;
          lastError = (e as Error).message;
          const status = e instanceof HttpError ? e.status : 0;
          if (status === 429) return; // rate limited: not the token's fault, try again on the next call
          tries[c.address] = (tries[c.address] ?? 0) + 1;
          if (status === 404 || tries[c.address] >= 3) b!.skipped.push(c.address);
        },
      ),
    );
    const r = await within(Promise.all(work), leftMs);
    closed = true;
    b.rows.push(...fresh);
    // Save after every chunk, so a call that the host cuts short loses nothing.
    // First sightings feed the accuracy tracker, which is the challenges' pick pool (first write wins, so a repeat is harmless).
    await Promise.all([set(k(network, id), b, TTL), ...fresh.map((row) => recordRadar([row]).catch(() => undefined))]);
    if (r === "timeout") break;
  }
  const left = (b.candidates ?? []).length - b.rows.length - b.skipped.length;
  if (left <= 0) {
    b.finishedAt = Date.now();
    const { candidates: _drop, tries: _tries, ...published } = b;
    await set(k(network, id), published, TTL);
    await set(k(network, "latest"), published, TTL);
    await listPush(k(network, "ids"), id);
  }
  return { network, id, done: left <= 0, scored: b.rows.length, skipped: b.skipped.length, of: b.size, left: Math.max(0, left), ms: Date.now() - t0, ...(left > 0 && lastError ? { error: lastError } : {}) };
}

export async function latestBatch(network = "solana"): Promise<Batch | null> {
  return get<Batch>(k(network, "latest"));
}

export async function batchById(network: string, id: string): Promise<Batch | null> {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}$/.test(id)) return null;
  const b = await get<Batch>(k(network, id));
  if (!b?.finishedAt) return null;
  const { candidates: _drop, ...published } = b;
  return published;
}

/** The last `n` finished batches, newest first (default: one day's worth). */
export async function recentBatches(network = "solana", n = batchesPerDay(BATCH_HOURS)): Promise<Batch[]> {
  const ids = (await listAll(k(network, "ids"))).slice(-n).reverse();
  const out: Batch[] = [];
  for (const id of ids) {
    const b = await batchById(network, id);
    if (b) out.push(b);
  }
  return out;
}

/** What Rug Radar shows: the latest batch, if it is not older than two slots. */
export async function radarFromBatch(network: string) {
  const b = await latestBatch(network);
  if (!b?.finishedAt || Date.now() - b.finishedAt > 2 * b.hours * 3600_000) return null;
  return { rows: b.rows, updatedAt: b.finishedAt, batch: meta(b) };
}

/**
 * Self-healing schedule: if the current slot has no finished batch, build (or continue) it now.
 * Called in the background after a Rug Radar request, so the app keeps a fresh batch even when no
 * cron is set up (local dev, a missed GitHub Actions run). A short lock keeps it to one builder at a time.
 * The cron (GitHub Actions) stays the way to get batches exactly on the hour.
 */
export async function ensureCurrentBatch(network: string) {
  if (!(BATCH_NETWORKS as string[]).includes(network)) return { skipped: true };
  const id = slotId(Date.now(), BATCH_HOURS);
  const b = await get<Batch>(k(network, id));
  if (b?.finishedAt) return { done: true, id };
  const lockKey = k(network, `lock:${id}`);
  const lock = await get<number>(lockKey);
  if (lock && Date.now() - lock < 90_000) return { busy: true, id };
  await set(lockKey, Date.now(), 180);
  try {
    return await runBatch(network, { deadlineMs: 40_000 });
  } finally {
    await del(lockKey).catch(() => undefined);
  }
}

/** Numbers for /stats: the latest batch and how many ran in the last 24 h. */
export async function batchStats(network = "solana") {
  const latest = await latestBatch(network);
  const ids = await listAll(k(network, "ids"));
  const dayAgo = Date.now() - 24 * 3600_000;
  const recent = ids.filter((id) => Date.parse(id.replace(/T(\d{2})$/, "T$1:00:00Z")) >= dayAgo);
  const verdicts: Record<string, number> = {};
  for (const r of latest?.rows ?? []) verdicts[r.verdict] = (verdicts[r.verdict] ?? 0) + 1;
  return {
    network,
    every: BATCH_HOURS,
    size: BATCH_SIZE,
    perDay: Math.floor(24 / BATCH_HOURS),
    total: ids.length,
    last24h: recent.length,
    latest: latest ? { ...meta(latest), verdicts } : null,
  };
}
