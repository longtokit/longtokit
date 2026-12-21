/**
 * Rug Radar batches: every BATCH_HOURS (default 4, so 6 a day) the server scores a fixed set of
 * long-tail tokens (default 100) and publishes it as one batch. Rug Radar, the challenges
 * (Rug Hunter, Rug Duel, Agent Arena) and agents (API, MCP) all read the same batch.
 * Pure helpers only (no I/O), so they are unit-tested.
 */

export const DEFAULT_BATCH_HOURS = 4;
export const DEFAULT_BATCH_SIZE = 100;
/** share of a batch taken from freshly launched pools; the rest comes from trending pools */
export const NEW_SHARE = 0.7;

const pad = (n: number) => String(n).padStart(2, "0");

/** Slot start (ms, UTC) that contains time t, for slots of `hours` hours starting at 00:00 UTC. */
export function slotStart(t: number, hours = DEFAULT_BATCH_HOURS): number {
  const d = new Date(t);
  const h = Math.floor(d.getUTCHours() / hours) * hours;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h);
}

/** Batch id for time t, e.g. "2026-12-21T08" (the UTC hour the slot starts). */
export function slotId(t: number, hours = DEFAULT_BATCH_HOURS): string {
  const s = new Date(slotStart(t, hours));
  return `${s.getUTCFullYear()}-${pad(s.getUTCMonth() + 1)}-${pad(s.getUTCDate())}T${pad(s.getUTCHours())}`;
}

/** When the next batch is due (start of the next slot). */
export function nextSlotAt(t: number, hours = DEFAULT_BATCH_HOURS): number {
  return slotStart(t, hours) + hours * 3600_000;
}

/** Batches per day for a slot length (4 h → 6). */
export const batchesPerDay = (hours = DEFAULT_BATCH_HOURS) => Math.floor(24 / hours);

/**
 * Pick `size` unique tokens: about NEW_SHARE from new pools, the rest from trending pools,
 * topping up from either list when the other runs short. Order: new first, then trending.
 */
export function mixCandidates<T extends { address: string }>(fresh: T[], hot: T[], size = DEFAULT_BATCH_SIZE): (T & { kind: "new" | "trending" })[] {
  const seen = new Set<string>();
  const out: (T & { kind: "new" | "trending" })[] = [];
  const take = (list: T[], kind: "new" | "trending", max: number) => {
    for (const x of list) {
      if (out.length >= size || max <= 0) break;
      if (seen.has(x.address)) continue;
      seen.add(x.address);
      out.push({ ...x, kind });
      max--;
    }
  };
  const wantNew = Math.round(size * NEW_SHARE);
  take(fresh, "new", wantNew);
  take(hot, "trending", size - out.length);
  take(fresh, "new", size - out.length); // top up when trending was short
  return out;
}
