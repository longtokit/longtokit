// Hall of Hunters: one weekly leaderboard across every challenge (pure rules, no I/O).
// Each game keeps its own points; the hall converts them to XP so the games can be added up:
//   XP = 10 per correct call + 10 per call that beat the model + 2 per call made (taking part counts).
// XP never goes down, so a bad week never costs more than a good one earns.
export const XP = { correct: 10, beat: 10, call: 2 } as const;

export type Side = "human" | "agent";
export type GameLine = { pts: number; picks: number; settled: number; correct: number; beats: number; pending: number };
export type BadgeId = "sharpshooter" | "model-breaker" | "rug-sniper" | "double-threat" | "workhorse";
export type HallRow = {
  id: string;
  side: Side;
  name: string;
  xp: number;
  picks: number;
  settled: number;
  correct: number;
  beats: number;
  pending: number;
  accuracy: number | null;
  games: { rh?: GameLine; duel?: GameLine };
  badges: BadgeId[];
};

export const BADGES: Record<BadgeId, { emoji: string; en: string; vi: string; rule: { en: string; vi: string } }> = {
  sharpshooter: { emoji: "🎯", en: "Sharpshooter", vi: "Xạ thủ", rule: { en: "70%+ right on 5+ scored calls", vi: "Đúng từ 70% trên 5+ lượt đã chấm" } },
  "model-breaker": { emoji: "🧠", en: "Model breaker", vi: "Phá mô hình", rule: { en: "Right 3+ times where the model was wrong", vi: "Đúng 3+ lần khi mô hình sai" } },
  "rug-sniper": { emoji: "🪤", en: "Rug sniper", vi: "Săn rug", rule: { en: "10+ correct calls", vi: "10+ lượt đoán đúng" } },
  "double-threat": { emoji: "⚔️", en: "Double threat", vi: "Song kiếm", rule: { en: "Played Rug Hunter and Rug Duel this week", vi: "Chơi cả Rug Hunter và Rug Duel trong tuần" } },
  workhorse: { emoji: "🔥", en: "Workhorse", vi: "Chăm chỉ", rule: { en: "20+ calls this week", vi: "20+ lượt đoán trong tuần" } },
};

export const xpOf = (g: { correct: number; beats: number; picks: number }) => XP.correct * g.correct + XP.beat * g.beats + XP.call * g.picks;

export function badgesOf(r: Omit<HallRow, "badges">): BadgeId[] {
  const b: BadgeId[] = [];
  if (r.settled >= 5 && r.correct / r.settled >= 0.7) b.push("sharpshooter");
  if (r.beats >= 3) b.push("model-breaker");
  if (r.correct >= 10) b.push("rug-sniper");
  if (r.games.rh && r.games.duel) b.push("double-threat");
  if (r.picks >= 20) b.push("workhorse");
  return b;
}

/** Merge each game's rows into one row per player, then rank by XP. */
export function buildHall(lines: { game: "rh" | "duel"; id: string; side: Side; name: string; line: GameLine }[]): HallRow[] {
  const by = new Map<string, Omit<HallRow, "badges" | "xp" | "accuracy">>();
  for (const l of lines) {
    const key = `${l.side}:${l.id}`;
    const cur = by.get(key) ?? { id: l.id, side: l.side, name: l.name, picks: 0, settled: 0, correct: 0, beats: 0, pending: 0, games: {} };
    const prev = cur.games[l.game];
    cur.games[l.game] = prev ? { pts: prev.pts + l.line.pts, picks: prev.picks + l.line.picks, settled: prev.settled + l.line.settled, correct: prev.correct + l.line.correct, beats: prev.beats + l.line.beats, pending: prev.pending + l.line.pending } : { ...l.line };
    cur.picks += l.line.picks;
    cur.settled += l.line.settled;
    cur.correct += l.line.correct;
    cur.beats += l.line.beats;
    cur.pending += l.line.pending;
    by.set(key, cur);
  }
  const rows = [...by.values()]
    .filter((r) => r.picks > 0)
    .map((r) => {
      const base = { ...r, xp: xpOf(r), accuracy: r.settled ? Math.round((r.correct / r.settled) * 1000) / 10 : null };
      return { ...base, badges: badgesOf(base) };
    });
  return rankHall(rows);
}

/** XP, then wins against the model, then correct calls, then fewer calls (sharper), then name. */
export function rankHall<T extends Pick<HallRow, "xp" | "beats" | "correct" | "picks" | "name">>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.xp - a.xp || b.beats - a.beats || b.correct - a.correct || a.picks - b.picks || a.name.localeCompare(b.name));
}

/** XP still needed to pass the row ranked just above (null for #1 or unranked). */
export function gapToNext(rows: Pick<HallRow, "xp">[], rank: number): number | null {
  if (rank <= 1 || rank > rows.length) return null;
  return rows[rank - 2].xp - rows[rank - 1].xp + 1;
}
