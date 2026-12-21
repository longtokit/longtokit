// Rug Hunter Weekly: pure game rules (no I/O), shared by the server, the UI and the tests.
// Players call RUG or LIVE on a token LongToKit first saw in the last 24h. The accuracy tracker re-checks it
// after 7 days ("rug" = liquidity fell >= 90%), and that result scores the pick. See docs/challenges/02.

export type Call = "RUG" | "LIVE";

export const RH = {
  maxPicksPerWeek: 20,
  /** a token can be picked while LongToKit first saw it less than this long ago */
  pickWindowH: 24,
  /** picks whose 7-day check never arrived are voided after this many days */
  voidAfterDays: 12,
  points: { beat: 10, undecided: 5, agree: 2, wrong: -4 },
} as const;

/** What the model "said": BLOCK means it expects a rug, SAFE means it expects the token to live, CAUTION is no call. */
export function modelCall(verdict: string): Call | null {
  if (verdict === "BLOCK") return "RUG";
  if (verdict === "SAFE") return "LIVE";
  return null;
}

export type PickOutcome = { correct: boolean; beat: boolean; pts: number };

/** Score one settled pick. */
export function scorePick(call: Call, verdict: string, rugged: boolean): PickOutcome {
  const correct = (call === "RUG") === rugged;
  if (!correct) return { correct, beat: false, pts: RH.points.wrong };
  const m = modelCall(verdict);
  if (m === null) return { correct, beat: false, pts: RH.points.undecided };
  if (m === call) return { correct, beat: false, pts: RH.points.agree };
  return { correct, beat: true, pts: RH.points.beat };
}

/** ISO-8601 week id in UTC, e.g. "2026-W52". Weeks start on Monday. */
export function weekId(t: number): string {
  const d = new Date(t);
  const day = (d.getUTCDay() + 6) % 7; // Mon = 0
  const thu = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3));
  const year = thu.getUTCFullYear();
  const week = Math.ceil(((thu.getTime() - Date.UTC(year, 0, 1)) / 864e5 + 1) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** Monday 00:00 UTC (start) and next Monday 00:00 UTC (end) of the week containing t. */
export function weekBounds(t: number): { start: number; end: number } {
  const d = new Date(t);
  const day = (d.getUTCDay() + 6) % 7;
  const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
  return { start, end: start + 7 * 864e5 };
}

export type Pick = {
  network: string;
  address: string;
  symbol: string;
  call: Call;
  /** LongToKit verdict frozen when the tracker first saw the token */
  verdict: string;
  score: number;
  liq0: number;
  /** when the tracker first saw the token (the 7-day clock starts here) */
  seenAt: number;
  at: number;
  result?: { rugged: boolean; drop: number; pts: number; correct: boolean; beat: boolean; at: number } | { void: true; at: number };
};

export type Summary = { pts: number; picks: number; settled: number; correct: number; beats: number; pending: number };

export function summarize(picks: Pick[]): Summary {
  const s: Summary = { pts: 0, picks: picks.length, settled: 0, correct: 0, beats: 0, pending: 0 };
  for (const p of picks) {
    if (!p.result) {
      s.pending++;
      continue;
    }
    if ("void" in p.result) continue;
    s.settled++;
    s.pts += p.result.pts;
    if (p.result.correct) s.correct++;
    if (p.result.beat) s.beats++;
  }
  return s;
}

/** Leaderboard order: points, then wins against the model, then correct calls, then fewer picks. */
export function rankBoard<T extends Summary & { wallet: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.pts - a.pts || b.beats - a.beats || b.correct - a.correct || a.picks - b.picks || a.wallet.localeCompare(b.wallet));
}
