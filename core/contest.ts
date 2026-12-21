// Which challenge (if any) a request comes from, and organic = all − contest. Pure, used by lib/server/stats.ts.
import { ARENA } from "./arena";

export type Contest = "arena" | "rug-hunter" | "rug-duel";
export const CONTESTS: Contest[] = ["arena", "rug-hunter", "rug-duel"];

/** arena: team id in x-longtokit-arena or x-longtokit-client-id; rug-hunter / rug-duel: x-longtokit-contest header (set by the games' token links). */
export function contestOf(h: Headers): Contest | null {
  for (const v of [h.get("x-longtokit-arena"), h.get("x-longtokit-client-id")]) if (ARENA.idPattern.test((v ?? "").trim().toLowerCase())) return "arena";
  const c = (h.get("x-longtokit-contest") ?? "").trim().toLowerCase();
  return (CONTESTS as string[]).includes(c) ? (c as Contest) : null;
}

/** a − b per numeric field, never below 0. Unique counts become a lower bound (a token or payer seen in both is removed). */
export function minus(a: Record<string, unknown>, b: Record<string, unknown> | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(a)) if (typeof v === "number" && !k.startsWith("src_")) out[k] = Math.max(0, v - (Number(b?.[k]) || 0));
  return out;
}
