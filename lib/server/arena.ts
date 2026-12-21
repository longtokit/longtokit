// Agent Arena: teams, attribution of settled x402 payments, leaderboard, judging.
//
// Keys
//   arena:team:{id}              Team JSON
//   arena:teams                  set of team ids
//   arena:owner:{wallet}         team id owned by that Phantom wallet (one team per wallet)
//   arena:stat:{tier}:{id}       hash: paid, usdcMicro, uniqueTokens, blocks, payers, lastAt
//   arena:mints|blocks|payers:{tier}:{id}   sets used for the distinct counts (Arena season only)
//   arena:paid:{tier}:{id}       every token the team paid to check, any time
//   arena:paid:solbase:{id}      same, but only real USDC on Solana mainnet or Base mainnet (what Rug Duel accepts)
//
// Tiers: "mainnet" = real USDC, counts only inside the season window (the prize board).
//        "testnet" = devnet / Sepolia, counts any time (practice board, to test your setup for free).
import "server-only";
import { randomBytes } from "node:crypto";
import { DUEL_PAID_NETWORKS } from "@/core/duel";
import { ARENA, cleanJudge, cleanTeam, emptyStats, eventFrom, scoreTeams, seasonPhase, type ArenaTier, type Season, type Team, type TeamStats } from "@/core/arena";
import { get, hgetall, hincr, sadd, set, smembers } from "./store";

const clean = (v?: string) => (v ?? "").replace(/\s+#.*$/, "").trim();

export function season(): Season {
  const start = Date.parse(clean(process.env.ARENA_START) || "2026-12-28T00:00:00Z");
  const end = Date.parse(clean(process.env.ARENA_END) || "2027-01-25T00:00:00Z");
  return { name: clean(process.env.ARENA_SEASON) || "Season 1", start, end };
}
/** Phantom wallets allowed to judge (comma separated). */
export const judges = () => clean(process.env.ARENA_JUDGES).split(",").map((s) => s.trim()).filter(Boolean);
export const isJudge = (wallet: string | null) => !!wallet && judges().includes(wallet);

export class ArenaError extends Error {
  constructor(msg: string, public status = 400) {
    super(msg);
  }
}

const teamKey = (id: string) => `arena:team:${id}`;
export const getTeam = (id: string) => get<Team>(teamKey(id));
export async function teamOf(wallet: string): Promise<Team | null> {
  const id = await get<string>(`arena:owner:${wallet}`);
  return id ? getTeam(id) : null;
}

export async function saveTeam(wallet: string, raw: unknown): Promise<Team> {
  let f;
  try {
    f = cleanTeam(raw);
  } catch (e) {
    throw new ArenaError((e as Error).message);
  }
  const now = Date.now();
  const mine = await teamOf(wallet);
  if (mine) {
    if (seasonPhase(season(), now) === "ended") throw new ArenaError("the season has ended; teams are frozen", 409);
    const t: Team = { ...mine, ...f, updatedAt: now };
    await set(teamKey(t.id), t);
    lbCache = null;
    return t;
  }
  // names are unique (case-insensitive) so the board is readable
  const ids = await smembers("arena:teams");
  for (const id of ids) {
    const o = await getTeam(id);
    if (o && o.name.toLowerCase() === f.name.toLowerCase()) throw new ArenaError("team name already taken", 409);
  }
  const id = `arena-${Array.from(randomBytes(10), (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("")}`;
  const t: Team = { id, owner: wallet, ...f, createdAt: now, updatedAt: now };
  await set(teamKey(id), t);
  await set(`arena:owner:${wallet}`, id);
  await sadd("arena:teams", id);
  lbCache = null;
  return t;
}

export async function judgeTeam(wallet: string, id: string, raw: unknown): Promise<Team> {
  if (!isJudge(wallet)) throw new ArenaError("judges only", 403);
  const t = await getTeam(id);
  if (!t) throw new ArenaError("team not found", 404);
  let j;
  try {
    j = cleanJudge(raw);
  } catch (e) {
    throw new ArenaError((e as Error).message);
  }
  t.judge = { ...j, by: wallet, at: Date.now() };
  await set(teamKey(id), t);
  lbCache = null;
  return t;
}

/** Team id carried by a request: x-longtokit-arena, else x-longtokit-client-id (LONGTOKIT_CLIENT_ID). */
export function teamIdFromHeaders(h: Headers): string | null {
  for (const v of [h.get("x-longtokit-arena"), h.get("x-longtokit-client-id")]) {
    const s = (v ?? "").trim().toLowerCase();
    if (ARENA.idPattern.test(s)) return s;
  }
  return null;
}

/**
 * Called from lib/server/x402.ts after a SUCCESSFUL settlement, with the handler's JSON body.
 * Unknown team ids are ignored, so a typo never creates phantom teams.
 */
/** Has this team paid real USDC (Solana mainnet or Base mainnet) for a check of this token? */
export async function teamPaidFor(teamId: string, mint: string): Promise<boolean> {
  return (await smembers(`arena:paid:solbase:${teamId}`)).includes(mint);
}

export async function recordArena(p: { teamId: string; tier: ArenaTier; network?: string; url: string; body: unknown; payer?: string; amountMicro: number; at?: number }) {
  const at = p.at ?? Date.now();
  if (!(await getTeam(p.teamId))) return { counted: false, reason: "unknown team" };
  const ev = eventFrom(p.url, p.body);
  // every settled paid check of a token, whatever the Arena season: Rug Duel needs it ("agents pay before they call")
  if (ev.mint) await sadd(`arena:paid:${p.tier}:${p.teamId}`, ev.mint);
  if (ev.mint && p.network && (DUEL_PAID_NETWORKS as readonly string[]).includes(p.network)) await sadd(`arena:paid:solbase:${p.teamId}`, ev.mint);
  if (p.tier === "mainnet" && seasonPhase(season(), at) !== "live") return { counted: false, reason: "outside season" };
  const k = `arena:stat:${p.tier}:${p.teamId}`;
  const add: Record<string, number> = { paid: 1, usdcMicro: p.amountMicro };
  if (ev.mint && (await sadd(`arena:mints:${p.tier}:${p.teamId}`, ev.mint))) add.uniqueTokens = 1;
  if (ev.blocked && ev.mint && (await sadd(`arena:blocks:${p.tier}:${p.teamId}`, ev.mint))) add.blocks = 1;
  if (p.payer && (await sadd(`arena:payers:${p.tier}:${p.teamId}`, p.payer))) add.payers = 1;
  await hincr(k, add);
  await set(`arena:last:${p.tier}:${p.teamId}`, at, 120 * 24 * 3600);
  lbCache = null;
  return { counted: true, ...ev };
}

async function statsOf(tier: ArenaTier, id: string): Promise<TeamStats> {
  const [h, last] = await Promise.all([hgetall(`arena:stat:${tier}:${id}`), get<number>(`arena:last:${tier}:${id}`)]);
  return { ...emptyStats(), ...h, lastAt: last ?? 0 };
}

let lbCache: { at: number; v: Awaited<ReturnType<typeof computeBoards>> } | null = null;
async function computeBoards() {
  const ids = await smembers("arena:teams");
  const teams = (await Promise.all(ids.map(getTeam))).filter((t): t is Team => !!t);
  const board = async (tier: ArenaTier) => scoreTeams(await Promise.all(teams.map(async (team) => ({ team, stats: await statsOf(tier, team.id) }))));
  return { mainnet: await board("mainnet"), testnet: await board("testnet") };
}
export async function boards() {
  if (lbCache && Date.now() - lbCache.at < 60_000) return lbCache.v;
  const v = await computeBoards();
  lbCache = { at: Date.now(), v };
  return v;
}

/** Public view of a team (owner wallet shortened, judge note hidden). */
const pub = (t: Team) => ({ id: t.id, name: t.name, framework: t.framework, repo: t.repo, demo: t.demo, about: t.about, owner: `${t.owner.slice(0, 4)}…${t.owner.slice(-4)}`, createdAt: t.createdAt, judged: !!t.judge });

export async function arenaState(wallet: string | null) {
  const s = season();
  const b = await boards();
  const mine = wallet ? await teamOf(wallet) : null;
  const row = (r: (typeof b.mainnet)[number]) => ({ team: pub(r.team), stats: r.stats, auto: r.auto, judge: r.judge, total: r.total });
  const judge = isJudge(wallet);
  return {
    season: { ...s, phase: seasonPhase(s, Date.now()) },
    weights: ARENA.weights,
    frameworks: ARENA.frameworks,
    teams: b.mainnet.length,
    boards: { mainnet: b.mainnet.map(row), testnet: b.testnet.map(row) },
    me: wallet
      ? {
          wallet,
          isJudge: judge,
          team: mine,
          rank: mine ? { mainnet: b.mainnet.findIndex((r) => r.team.id === mine.id) + 1, testnet: b.testnet.findIndex((r) => r.team.id === mine.id) + 1 } : null,
          stats: mine ? { mainnet: await statsOf("mainnet", mine.id), testnet: await statsOf("testnet", mine.id) } : null,
        }
      : null,
    // judges see every team's own judge record (to edit it)
    judging: judge ? b.mainnet.map((r) => ({ id: r.team.id, name: r.team.name, repo: r.team.repo, demo: r.team.demo, judge: r.team.judge ?? null })) : undefined,
  };
}
