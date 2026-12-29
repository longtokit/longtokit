// Hall of Hunters: one weekly board across Rug Hunter Weekly and Rug Duel, plus the Agent Arena top.
// Rules (XP, badges, order) live in core/leaderboard.ts.
import "server-only";
import { buildHall, gapToNext, type HallRow } from "@/core/leaderboard";
import { weekBounds, weekId } from "@/core/rug-hunter";
import { board as rhBoard } from "./rug-hunter";
import { duelHallView, duelWeekRows } from "./duel";
import { boards as arenaBoards, season as arenaSeason, teamOf } from "./arena";
import { seasonPhase } from "@/core/arena";

const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;

async function hallFor(week: string): Promise<HallRow[]> {
  const [rh, duel] = await Promise.all([rhBoard(week, 1000), duelWeekRows(week)]);
  return buildHall([
    ...rh.all.map((r) => ({ game: "rh" as const, id: r.wallet, side: "human" as const, name: short(r.wallet), line: r })),
    ...duel.map((r) => ({ game: "duel" as const, id: r.player.slice(2), side: r.side, name: r.side === "human" ? short(r.player.slice(2)) : r.name, line: r })),
  ]);
}

let cache: { at: number; week: string; v: Awaited<ReturnType<typeof compute>> } | null = null;
async function compute(now: number) {
  const week = weekId(now);
  const prevWeek = weekId(now - 7 * 864e5);
  const [hall, prev, duel, arena] = await Promise.all([hallFor(week), hallFor(prevWeek), duelHallView(now), arenaBoards()]);
  const as = arenaSeason();
  const top = (rows: typeof arena.mainnet) =>
    rows.slice(0, 10).map((r) => ({ id: r.team.id, name: r.team.name, framework: r.team.framework, total: r.total, paid: r.stats.paid, uniqueTokens: r.stats.uniqueTokens, blocks: r.stats.blocks, usdc: r.stats.usdcMicro / 1e6 }));
  return {
    week,
    weekStart: weekBounds(now).start,
    weekEnd: weekBounds(now).end,
    hall,
    lastWeek: { week: prevWeek, top: prev.slice(0, 3) },
    duel,
    arena: {
      season: { ...as, phase: seasonPhase(as, now) },
      teams: arena.mainnet.length,
      top: top(arena.mainnet),
      // devnet board: shows agents that are practising; it never counts for the season
      // usage points only: judges score the season, not practice
      practice: top(arena.testnet.map((r) => ({ ...r, total: r.auto })).sort((a, b) => b.total - a.total)),
      practiceTotals: {
        teams: arena.testnet.filter((r) => r.stats.paid > 0).length,
        paid: arena.testnet.reduce((a, r) => a + r.stats.paid, 0),
        blocks: arena.testnet.reduce((a, r) => a + r.stats.blocks, 0),
        usdc: arena.testnet.reduce((a, r) => a + r.stats.usdcMicro, 0) / 1e6,
      },
    },
    totals: {
      players: hall.filter((r) => r.side === "human").length,
      agents: hall.filter((r) => r.side === "agent").length,
      calls: hall.reduce((a, r) => a + r.picks, 0),
      scored: hall.reduce((a, r) => a + r.settled, 0),
      correct: hall.reduce((a, r) => a + r.correct, 0),
      beats: hall.reduce((a, r) => a + r.beats, 0),
    },
  };
}

/** Public board (cached 30s) plus, for a signed-in wallet, where the wallet and its agent team stand. */
export async function leaderboard(wallet: string | null, now = Date.now()) {
  const week = weekId(now);
  if (!cache || cache.week !== week || now - cache.at > 30_000) cache = { at: now, week, v: await compute(now) };
  const v = cache.v;
  let me = null;
  if (wallet) {
    const team = await teamOf(wallet);
    const find = (side: "human" | "agent", id?: string) => {
      if (!id) return null;
      const i = v.hall.findIndex((r) => r.side === side && r.id === id);
      return i < 0 ? { rank: null, row: null, gap: null } : { rank: i + 1, row: v.hall[i], gap: gapToNext(v.hall, i + 1) };
    };
    me = { wallet, name: short(wallet), human: find("human", wallet), team: team ? { id: team.id, name: team.name, ...find("agent", team.id) } : null };
  }
  return { ...v, hall: v.hall.slice(0, 100), size: v.hall.length, me };
}
