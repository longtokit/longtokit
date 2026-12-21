// Challenge prizes: pure rules shared by every challenge (Rug Duel first). See docs/challenges/07.
// Judges attach prizes to a season ("Top 1 · Humans · 100 USDC"). When results are final, the winning wallet
// (a human player, or the owner of a winning agent team) claims, but only after linking Telegram AND verifying an email.

export type PrizeSide = "all" | "human" | "agent";
export type Prize = { id: string; side: PrizeSide; rank: number; reward: string };

export const PRIZES = { max: 20, rank: [1, 100] as const, rewardLen: 60 };

/** Validate the judges' prize list. Ids are stable: "{side}-{rank}". */
export function cleanPrizes(raw: unknown): Prize[] {
  if (!Array.isArray(raw)) throw new Error("prizes must be a list");
  if (raw.length > PRIZES.max) throw new Error(`at most ${PRIZES.max} prizes`);
  const out: Prize[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    const side = String(r?.side ?? "all") as PrizeSide;
    if (!["all", "human", "agent"].includes(side)) throw new Error("prize side must be all, human or agent");
    const rank = Number(r?.rank);
    if (!Number.isInteger(rank) || rank < PRIZES.rank[0] || rank > PRIZES.rank[1]) throw new Error(`prize rank must be ${PRIZES.rank[0]}–${PRIZES.rank[1]}`);
    const reward = String(r?.reward ?? "").replace(/\s+/g, " ").trim();
    if (!reward || reward.length > PRIZES.rewardLen) throw new Error(`prize reward: 1–${PRIZES.rewardLen} characters`);
    const id = `${side}-${rank}`;
    if (out.some((p) => p.id === id)) throw new Error(`duplicate prize: ${side} #${rank}`);
    out.push({ id, side, rank, reward });
  }
  return out.sort((a, b) => a.side.localeCompare(b.side) || a.rank - b.rank);
}

/**
 * Winner of each prize from a ranked board (best first). Only qualified rows win; "human"/"agent" prizes use the
 * ranking inside that side. A player may win several prizes (e.g. #1 overall and #1 humans).
 */
export function winners<T extends { side: "human" | "agent"; qualified: boolean }>(prizes: Prize[], ranked: T[]): Record<string, T | null> {
  const out: Record<string, T | null> = {};
  for (const p of prizes) {
    const pool = ranked.filter((r) => r.qualified && (p.side === "all" || r.side === p.side));
    out[p.id] = pool[p.rank - 1] ?? null;
  }
  return out;
}

export type Identity = { telegram: boolean; email: boolean };
/** What still blocks a claim, in order. Empty list = may claim. */
export function claimBlockers(o: { final: boolean; isWinner: boolean; claimed: boolean; identity: Identity }): ("not_final" | "not_winner" | "claimed" | "telegram" | "email")[] {
  const b: ("not_final" | "not_winner" | "claimed" | "telegram" | "email")[] = [];
  if (!o.final) b.push("not_final");
  if (!o.isWinner) b.push("not_winner");
  if (o.claimed) b.push("claimed");
  if (!o.identity.telegram) b.push("telegram");
  if (!o.identity.email) b.push("email");
  return b;
}

/** Plain email check (no display names, no IP literals); lower-cased. */
export function cleanEmail(raw: unknown): string {
  const e = String(raw ?? "").trim().toLowerCase();
  if (e.length > 254 || !/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e)) throw new Error("enter a valid email address");
  return e;
}
export const maskEmail = (e: string) => {
  const [u, d] = e.split("@");
  return `${u.slice(0, 2)}${"•".repeat(Math.max(1, Math.min(6, u.length - 2)))}@${d}`;
};
