// Rug Duel agent seats: a monthly cap on agent teams (UTC calendar month), with a waiting list.
// Why: every agent call is one paid x402 settlement on mainnet. CDP's facilitator settles the first
// 1,000 per month for free; 8 teams × 20 calls/week × ~4.4 weeks ≈ 700 settlements, which leaves headroom.
// Teams left on a month's waiting list get the first claim on next month's seats for PRIORITY_H hours.
export const SEATS_DEFAULT = 8;
export const PRIORITY_H = 72;
export const FREE_SETTLEMENTS = 1000;
const H = 3600_000;

export type SeatStatus = "seated" | "waitlist" | "none";
export type SeatDecision = "seated" | "granted" | "waitlist";

export const monthId = (t: number) => new Date(t).toISOString().slice(0, 7);
export const monthStart = (t: number) => {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
};
export const nextMonthStart = (t: number) => {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
};
export const prevMonthId = (t: number) => {
  const d = new Date(t);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
};
export const priorityUntil = (t: number) => monthStart(t) + PRIORITY_H * H;

/** Worst-case paid settlements a month for `seats` teams at `perWeek` calls (a month spans at most 31 days). */
export const monthlySettlements = (seats: number, perWeek: number) => Math.ceil(seats * perWeek * (31 / 7));

/**
 * Can `team` take a seat now?
 * seated: already holds one this month · granted: a seat is free · waitlist: month is full.
 * During the priority window, seats still owed to last month's waiting list are held back for them.
 */
export function seatDecision(o: { team: string; cap: number; seated: string[]; waitPrev: string[]; now: number }): SeatDecision {
  if (o.seated.includes(o.team)) return "seated";
  const inPriority = o.now < priorityUntil(o.now);
  const owed = inPriority ? o.waitPrev.filter((t) => t !== o.team && !o.seated.includes(t)).length : 0;
  const isPriority = inPriority && o.waitPrev.includes(o.team);
  const free = o.cap - o.seated.length - (isPriority ? 0 : owed);
  return free > 0 ? "granted" : "waitlist";
}
