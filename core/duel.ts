// Rug Duel — Humans vs Agents: pure rules (no I/O), shared by the server, the UI and the tests. See docs/challenges/06.
// Humans (Phantom) and agents (Agent Arena teams, secret duel key) call RUG / LIVE with a confidence level on the
// same pool of new tokens, under the same limits. The LongToKit model plays too, as the baseline. Seasons are created
// by judges (Season 1, 2, 3 … through the year) and are independent of Rug Hunter and Agent Arena.
import { modelCall, weekBounds, weekId, type Call } from "./rug-hunter";
import type { Prize } from "./prizes";

export type Confidence = "low" | "mid" | "high";
export type Side = "human" | "agent";

export const DUEL = {
  points: { low: { win: 1, lose: -1 }, mid: { win: 2, lose: -3 }, high: { win: 3, lose: -6 } },
  beatModelBonus: 3,
  /** the model plays every token it has an opinion on at this level */
  modelConfidence: "mid" as Confidence,
  pickWindowH: 24,
  voidAfterDays: 12,
  limits: { picks: [5, 50], minSettled: [1, 20], days: [1, 366], minLiq: [0, 1_000_000] },
  defaults: { maxPicksPerWeek: 20, minSettled: 5, paidCheckTier: "mainnet" as PaidTier, minLiqUsd: 2000 },
} as const;

/** Agents send a probability p in [0.5, 1]; humans pick a level. Same three levels for both sides. */
export function confidenceFromP(p: number): Confidence {
  if (!Number.isFinite(p) || p < 0.5 || p > 1) throw new Error("p must be between 0.5 and 1");
  return p < 0.65 ? "low" : p < 0.85 ? "mid" : "high";
}

export type DuelOutcome = { correct: boolean; beat: boolean; pts: number };
export function scoreDuel(call: Call, conf: Confidence, verdict: string, rugged: boolean): DuelOutcome {
  const correct = (call === "RUG") === rugged;
  const t = DUEL.points[conf];
  if (!correct) return { correct, beat: false, pts: t.lose };
  const m = modelCall(verdict);
  const beat = m !== null && m !== call;
  return { correct, beat, pts: t.win + (beat ? DUEL.beatModelBonus : 0) };
}
/** The model's own score on a token (no bonus against itself); null when it made no call (CAUTION). */
export function scoreModel(verdict: string, rugged: boolean): DuelOutcome | null {
  const m = modelCall(verdict);
  if (!m) return null;
  const correct = (m === "RUG") === rugged;
  const t = DUEL.points[DUEL.modelConfidence];
  return { correct, beat: false, pts: correct ? t.win : t.lose };
}

// ---------------- seasons ----------------
/**
 * Agents must always pay for a LongToKit check of a token (x402, settled, credited to their Arena team) before
 * calling it. Decided 21/12/2026: only real USDC counts, on Solana mainnet or Base mainnet (no devnet, no other EVM chain).
 */
export type PaidTier = "mainnet";
export const DUEL_PAID_NETWORKS = ["solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp", "eip155:8453"] as const;
export type SeasonRules = { maxPicksPerWeek: number; minSettled: number; paidCheckTier: PaidTier; minLiqUsd: number };
export type DuelSeason = { id: string; n: number; name: string; start: number; end: number; rules: SeasonRules; prizes: Prize[]; createdBy: string; createdAt: number; updatedAt: number };
export type Phase = "upcoming" | "live" | "ended";
export const phaseOf = (s: Pick<DuelSeason, "start" | "end">, now: number): Phase => (now < s.start ? "upcoming" : now < s.end ? "live" : "ended");
export const liveSeason = (all: DuelSeason[], now: number) => all.find((s) => phaseOf(s, now) === "live") ?? null;

const num = (v: unknown, [lo, hi]: readonly [number, number], field: string, dflt: number) => {
  if (v === undefined || v === null || v === "") return dflt;
  const n = Number(v);
  if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`${field} must be ${lo}–${hi}`);
  return Math.round(n);
};
const time = (v: unknown, field: string) => {
  const t = typeof v === "number" ? v : Date.parse(String(v ?? ""));
  if (!Number.isFinite(t)) throw new Error(`${field} must be a date`);
  return t;
};

/**
 * Create (no id) or edit (id) a season. Judges only; the caller checks that.
 * - New seasons get the next number (Season 1, 2, 3 …) and must not overlap another season.
 * - Upcoming seasons can change everything. Live seasons can change only name and end (rules are frozen once play starts).
 * - Ended seasons are read-only.
 */
export function upsertSeason(all: DuelSeason[], raw: unknown, by: string, now: number): { season: DuelSeason; all: DuelSeason[] } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const existing = r.id ? all.find((s) => s.id === r.id) : undefined;
  if (r.id && !existing) throw new Error("season not found");
  const phase = existing ? phaseOf(existing, now) : "upcoming";
  if (phase === "ended") throw new Error("this season has ended and is read-only");
  const n = existing?.n ?? Math.max(0, ...all.map((s) => s.n)) + 1;
  const name = String(r.name ?? "").replace(/\s+/g, " ").trim().slice(0, 40) || existing?.name || `Season ${n}`;
  const start = phase === "live" ? existing!.start : time(r.start ?? existing?.start, "start");
  const end = time(r.end ?? existing?.end, "end");
  const days = (end - start) / 864e5;
  if (days < DUEL.limits.days[0] || days > DUEL.limits.days[1]) throw new Error(`a season lasts ${DUEL.limits.days[0]}–${DUEL.limits.days[1]} days`);
  if (!existing && start < now - 60_000) throw new Error("start must be in the future");
  if (end <= now) throw new Error("end must be in the future");
  const D = DUEL.defaults;
  const rules: SeasonRules =
    phase === "live"
      ? existing!.rules
      : {
          maxPicksPerWeek: num(r.maxPicksPerWeek ?? existing?.rules.maxPicksPerWeek, DUEL.limits.picks, "maxPicksPerWeek", D.maxPicksPerWeek),
          minSettled: num(r.minSettled ?? existing?.rules.minSettled, DUEL.limits.minSettled, "minSettled", D.minSettled),
          paidCheckTier: "mainnet", // fixed for every season
          minLiqUsd: num(r.minLiqUsd ?? existing?.rules.minLiqUsd, DUEL.limits.minLiq, "minLiqUsd", D.minLiqUsd),
        };
  const clash = all.find((s) => s.id !== existing?.id && start < s.end && s.start < end);
  if (clash) throw new Error(`overlaps ${clash.name} (${new Date(clash.start).toISOString().slice(0, 10)} → ${new Date(clash.end).toISOString().slice(0, 10)})`);
  const season: DuelSeason = { id: existing?.id ?? `s${n}`, n, name, start, end, rules, prizes: existing?.prizes ?? [], createdBy: existing?.createdBy ?? by, createdAt: existing?.createdAt ?? now, updatedAt: now };
  const next = [...all.filter((s) => s.id !== season.id), season].sort((a, b) => a.start - b.start);
  return { season, all: next };
}
export function deleteSeason(all: DuelSeason[], id: string, now: number): DuelSeason[] {
  const s = all.find((x) => x.id === id);
  if (!s) throw new Error("season not found");
  if (phaseOf(s, now) !== "upcoming") throw new Error("only a season that has not started can be deleted");
  return all.filter((x) => x.id !== id);
}

// ---------------- picks, summaries, factions ----------------
export type DuelPick = {
  network: string;
  address: string;
  symbol: string;
  call: Call;
  conf: Confidence;
  p?: number;
  verdict: string;
  liq0: number;
  seenAt: number;
  at: number;
  result?: { rugged: boolean; drop: number; pts: number; correct: boolean; beat: boolean; at: number } | { void: true; at: number };
};
export type DuelSummary = { side: Side; name: string; pts: number; picks: number; settled: number; correct: number; beats: number; pending: number };

export function summarizeDuel(side: Side, name: string, picks: DuelPick[]): DuelSummary {
  const s: DuelSummary = { side, name, pts: 0, picks: picks.length, settled: 0, correct: 0, beats: 0, pending: 0 };
  for (const p of picks) {
    if (!p.result) s.pending++;
    else if (!("void" in p.result)) {
      s.settled++;
      s.pts += p.result.pts;
      if (p.result.correct) s.correct++;
      if (p.result.beat) s.beats++;
    }
  }
  return s;
}

export type Faction = { side: Side | "model"; players: number; settled: number; pts: number; avg: number | null; accuracy: number | null };
/** Average points per settled call, per side. Averages, not totals, so the bigger side does not win by headcount. */
export function factions(board: DuelSummary[], model: { pts: number; n: number; correct: number }): Faction[] {
  const f = (side: Side): Faction => {
    const rows = board.filter((r) => r.side === side);
    const settled = rows.reduce((a, r) => a + r.settled, 0);
    const pts = rows.reduce((a, r) => a + r.pts, 0);
    const correct = rows.reduce((a, r) => a + r.correct, 0);
    return { side, players: rows.length, settled, pts, avg: settled ? Math.round((pts / settled) * 100) / 100 : null, accuracy: settled ? Math.round((correct / settled) * 1000) / 10 : null };
  };
  const m: Faction = { side: "model", players: 1, settled: model.n, pts: model.pts, avg: model.n ? Math.round((model.pts / model.n) * 100) / 100 : null, accuracy: model.n ? Math.round((model.correct / model.n) * 1000) / 10 : null };
  return [f("human"), f("agent"), m];
}

/** Season ranking: qualified players (≥ minSettled scored calls) first, then points, accuracy, fewer calls. */
export function rankDuel<T extends DuelSummary>(rows: T[], minSettled: number): (T & { qualified: boolean })[] {
  return rows
    .map((r) => ({ ...r, qualified: r.settled >= minSettled }))
    .sort((a, b) => Number(b.qualified) - Number(a.qualified) || b.pts - a.pts || b.correct / (b.settled || 1) - a.correct / (a.settled || 1) || a.picks - b.picks || a.name.localeCompare(b.name));
}

/** ISO weeks (UTC, Monday start) that a season has reached so far, oldest first. */
export function seasonWeeks(s: Pick<DuelSeason, "start" | "end">, now: number): string[] {
  const out: string[] = [];
  const last = Math.min(now, s.end - 1);
  for (let t = weekBounds(s.start).start; t <= last; t += 7 * 864e5) {
    const w = weekId(Math.max(t, s.start));
    if (!out.includes(w)) out.push(w);
  }
  return out;
}

/** Judges may edit prizes until the season ends; afterwards they are frozen (claims depend on them). */
export function canEditPrizes(s: Pick<DuelSeason, "start" | "end">, now: number) {
  return phaseOf(s, now) !== "ended";
}
