// Rug Duel — Humans vs Agents: seasons, picks, agent keys, settlement, boards. Rules live in core/duel.ts.
//
// Keys
//   duel:seasons                       DuelSeason[]   (judges create Season 1, 2, 3 …)
//   duel:picks:{season}:{player}       DuelPick[]     player = h:{wallet} | a:{teamId}
//   duel:open                          set "{season}|{player}" with unsettled picks
//   duel:board:{season}                { [player]: DuelSummary }        (whole season)
//   duel:wk:{season}:{week}            { [player]: DuelSummary }        (calls made that ISO week)
//   duel:wkmodel:{season}:{week}       hash pts, n, correct             (model, by week of the call)
//   duel:model:{season}                hash pts, n, correct   (the model, on the tokens players called)
//   duel:modelseen:{season}            set of tokens already scored for the model
//   duel:key:{sha256}                  teamId    (agent duel key, stored hashed)
//   duel:teamkey:{teamId}              { sha, prefix, createdAt }
//   duel:stats                         hash picks, human, agent, players
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { DUEL, canEditPrizes, confidenceFromP, deleteSeason, factions, liveSeason, phaseOf, rankDuel, scoreDuel, scoreModel, seasonWeeks, summarizeDuel, upsertSeason, type Confidence, type DuelPick, type DuelSeason, type DuelSummary, type Side } from "@/core/duel";
import { cleanPrizes, winners, claimBlockers } from "@/core/prizes";
import { PrizeError, claimPrize, getClaim, identity, markPaid, publicClaim } from "./prizes";
import { weekId, type Call } from "@/core/rug-hunter";
import type { Tracked } from "./outcomes";
import { pool } from "./rug-hunter";
import { getTeam, teamOf, teamPaidFor } from "./arena";
import { claimSeat, seatView } from "./duel-seats";
import { del, get, hgetall, hincr, sadd, set, smembers, srem } from "./store";

const H = 3600_000;
const TTL = 400 * 24 * 3600;
const clean = (v?: string) => (v ?? "").replace(/\s+#.*$/, "").trim();
/** Judges: CHALLENGE_JUDGES, plus ARENA_JUDGES so one list can serve every challenge. */
export const duelJudges = () => [...new Set([...clean(process.env.CHALLENGE_JUDGES).split(","), ...clean(process.env.ARENA_JUDGES).split(",")].map((s) => s.trim()).filter(Boolean))];
export const isDuelJudge = (w: string | null) => !!w && duelJudges().includes(w);

export class DuelError extends Error {
  constructor(msg: string, public status = 400) {
    super(msg);
  }
}
const wrap = <T>(fn: () => T): T => {
  try {
    return fn();
  } catch (e) {
    throw e instanceof DuelError ? e : new DuelError((e as Error).message);
  }
};

// ---------------- seasons ----------------
/** Seasons, normalised (older records may miss prizes or the paid-check tier). */
export const seasons = async () =>
  ((await get<DuelSeason[]>("duel:seasons")) ?? []).map((x) => ({ ...x, prizes: x.prizes ?? [], rules: { ...x.rules, paidCheckTier: "mainnet" as const } }));
export async function saveSeason(wallet: string, raw: unknown) {
  if (!isDuelJudge(wallet)) throw new DuelError("judges only", 403);
  const current = await seasons();
  const { season, all } = wrap(() => upsertSeason(current, raw, wallet, Date.now()));
  await set("duel:seasons", all);
  return season;
}
export async function removeSeason(wallet: string, id: string) {
  if (!isDuelJudge(wallet)) throw new DuelError("judges only", 403);
  const current = await seasons();
  await set("duel:seasons", wrap(() => deleteSeason(current, id, Date.now())));
}

export async function savePrizes(wallet: string, seasonId: string, raw: unknown) {
  if (!isDuelJudge(wallet)) throw new DuelError("judges only", 403);
  const all = await seasons();
  const x = all.find((q) => q.id === seasonId);
  if (!x) throw new DuelError("season not found", 404);
  if (!canEditPrizes(x, Date.now())) throw new DuelError("the season has ended: prizes are frozen", 409);
  x.prizes = wrap(() => cleanPrizes(raw));
  x.updatedAt = Date.now();
  await set("duel:seasons", all);
  return x;
}

// ---------------- agent duel keys ----------------
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
/** New key for the caller's Arena team; the old one stops working. Returned once, stored hashed. */
export async function rotateKey(wallet: string) {
  const team = await teamOf(wallet);
  if (!team) throw new DuelError("register an Agent Arena team first (/challenges/agent-arena)", 409);
  const old = await get<{ sha: string }>(`duel:teamkey:${team.id}`);
  if (old) await del(`duel:key:${old.sha}`);
  const key = `ltkd_${randomBytes(24).toString("base64url")}`;
  const h = sha(key);
  await set(`duel:key:${h}`, team.id);
  await set(`duel:teamkey:${team.id}`, { sha: h, prefix: key.slice(0, 9), createdAt: Date.now() });
  return { key, prefix: key.slice(0, 9), teamId: team.id };
}
/** Arena team owner: take one of this month's agent seats now, or join the waiting list. */
export async function reserveSeat(wallet: string) {
  const team = await teamOf(wallet);
  if (!team) throw new DuelError("register an Agent Arena team first (/challenges/agent-arena)", 409);
  const r = await claimSeat(team.id, team.name);
  return { ...r, seats: await seatView(team.id, liveSeason(await seasons(), Date.now())?.rules.maxPicksPerWeek ?? DUEL.defaults.maxPicksPerWeek) };
}
export async function revokeKey(wallet: string) {
  const team = await teamOf(wallet);
  if (!team) throw new DuelError("no Agent Arena team", 409);
  const old = await get<{ sha: string }>(`duel:teamkey:${team.id}`);
  if (old) await del(`duel:key:${old.sha}`);
  await del(`duel:teamkey:${team.id}`);
}
export async function teamFromKey(authorization: string | null): Promise<string | null> {
  const m = /^Bearer\s+(ltkd_[A-Za-z0-9_-]{20,64})$/.exec((authorization ?? "").trim());
  return m ? get<string>(`duel:key:${sha(m[1])}`) : null;
}

// ---------------- picks ----------------
const picksKey = (s: string, p: string) => `duel:picks:${s}:${p}`;
const playerId = (side: Side, id: string) => `${side === "human" ? "h" : "a"}:${id}`;
const shortW = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;

async function writeBoard(season: string, player: string, side: Side, name: string, picks: DuelPick[], weeks?: string[]) {
  const b = (await get<Record<string, DuelSummary>>(`duel:board:${season}`)) ?? {};
  b[player] = summarizeDuel(side, name, picks);
  await set(`duel:board:${season}`, b, TTL);
  // weekly boards: only the weeks whose calls changed
  for (const w of weeks ?? [...new Set(picks.map((p) => weekId(p.at)))]) {
    const wb = (await get<Record<string, DuelSummary>>(`duel:wk:${season}:${w}`)) ?? {};
    wb[player] = summarizeDuel(side, name, picks.filter((p) => weekId(p.at) === w));
    await set(`duel:wk:${season}:${w}`, wb, TTL);
  }
}

export async function makeDuelPick(o: { side: Side; id: string; name: string; network: string; address: string; call: Call; conf: Confidence; p?: number }) {
  if (o.call !== "RUG" && o.call !== "LIVE") throw new DuelError("call must be RUG or LIVE");
  if (!["low", "mid", "high"].includes(o.conf)) throw new DuelError("confidence must be low, mid or high");
  const now = Date.now();
  const season = liveSeason(await seasons(), now);
  if (!season) throw new DuelError("no Rug Duel season is running right now", 409);
  const rec = await get<Tracked>(`trk:${o.network}:${o.address}`);
  if (!rec) throw new DuelError("this token is not in the Rug Duel pool");
  if (now - rec.t >= DUEL.pickWindowH * H) throw new DuelError("calls are closed for this token (first seen more than 24h ago)");
  if (rec.liq < season.rules.minLiqUsd) throw new DuelError(`liquidity below this season's minimum (${season.rules.minLiqUsd} USD)`);
  // agents need one of this month's seats (checked before they pay, so a waitlisted team spends nothing)
  if (o.side === "agent") {
    const seat = await claimSeat(o.id, o.name, now);
    if (seat.status === "waitlist") {
      const v = await seatView(o.id, season.rules.maxPicksPerWeek, now);
      throw new DuelError(`all ${v.cap} agent seats for ${v.month} are taken: your team is #${seat.position} on the waiting list and gets first claim on next month's seats (opens ${v.nextMonthAt}, held for waiting-list teams for 72h)`, 409);
    }
  }
  // agents always pay first: a settled x402 check of this token, credited to their Arena team
  if (o.side === "agent" && !(await teamPaidFor(o.id, o.address))) {
    throw new DuelError(
      "pay for a LongToKit check of this token first, in real USDC on Solana mainnet or Base mainnet (x402 via /api/mainnet/solana/… or /api/mainnet/base/…, sent with your team id as x-longtokit-arena or LONGTOKIT_CLIENT_ID), then call it",
      402,
    );
  }
  const player = playerId(o.side, o.id);
  const picks = (await get<DuelPick[]>(picksKey(season.id, player))) ?? [];
  if (picks.some((p) => p.network === o.network && p.address === o.address)) throw new DuelError("already called this token", 409);
  const wk = weekId(now);
  const thisWeek = picks.filter((p) => weekId(p.at) === wk).length;
  if (thisWeek >= season.rules.maxPicksPerWeek) throw new DuelError(`weekly limit reached (${season.rules.maxPicksPerWeek} calls)`, 429);
  const pick: DuelPick = { network: o.network, address: o.address, symbol: rec.symbol, call: o.call, conf: o.conf, p: o.p, verdict: rec.verdict, liq0: rec.liq, seenAt: rec.t, at: now };
  picks.push(pick);
  await set(picksKey(season.id, player), picks, TTL);
  await sadd(`duel:players:${season.id}`, player);
  await sadd("duel:open", `${season.id}|${player}`);
  await writeBoard(season.id, player, o.side, o.name, picks, [wk]);
  const add: Record<string, number> = { picks: 1, [o.side]: 1 };
  if (await sadd("duel:players:all", player)) add.players = 1;
  await hincr("duel:stats", add).catch(() => undefined);
  return { pick, season: season.id, locksAt: rec.t + DUEL.pickWindowH * H, picksLeftThisWeek: season.rules.maxPicksPerWeek - thisWeek - 1 };
}

/** Score picks whose token got its 7-day check; the model is scored once per token players called. */
export async function settleDuel(deadlineMs = 8_000) {
  const t0 = Date.now();
  let settled = 0;
  const open = await smembers("duel:open");
  for (const entry of open) {
    if (Date.now() - t0 > deadlineMs) break;
    const i = entry.indexOf("|");
    const season = entry.slice(0, i);
    const player = entry.slice(i + 1);
    const picks = (await get<DuelPick[]>(picksKey(season, player))) ?? [];
    const weeks = new Set<string>();
    for (const p of picks) {
      if (p.result) continue;
      const rec = await get<Tracked>(`trk:${p.network}:${p.address}`);
      if (rec?.d7) {
        p.result = { rugged: rec.d7.rugged, drop: rec.d7.drop, ...scoreDuel(p.call, p.conf, p.verdict, rec.d7.rugged), at: Date.now() };
        weeks.add(weekId(p.at));
        settled++;
        if (await sadd(`duel:modelseen:${season}`, `${p.network}:${p.address}`)) {
          const m = scoreModel(p.verdict, rec.d7.rugged);
          if (m) {
            const add = { pts: m.pts, n: 1, correct: m.correct ? 1 : 0 };
            await hincr(`duel:model:${season}`, add);
            await hincr(`duel:wkmodel:${season}:${weekId(p.at)}`, add);
          }
        }
      } else if (!rec || Date.now() - p.seenAt > DUEL.voidAfterDays * 864e5) {
        p.result = { void: true, at: Date.now() };
        weeks.add(weekId(p.at));
      }
    }
    if (weeks.size) {
      await set(picksKey(season, player), picks, TTL);
      const prev = ((await get<Record<string, DuelSummary>>(`duel:board:${season}`)) ?? {})[player];
      await writeBoard(season, player, prev?.side ?? (player.startsWith("a:") ? "agent" : "human"), prev?.name ?? player, picks, [...weeks]);
    }
    if (picks.every((p) => p.result)) await srem("duel:open", entry);
  }
  return { open: open.length, settled };
}

// ---------------- views ----------------
/** Board + factions for the whole season, or for one ISO week (calls made that week). */
async function seasonBoard(s: DuelSeason, week?: string) {
  const b = (await get<Record<string, DuelSummary>>(week ? `duel:wk:${s.id}:${week}` : `duel:board:${s.id}`)) ?? {};
  const m = await hgetall(week ? `duel:wkmodel:${s.id}:${week}` : `duel:model:${s.id}`);
  // a week is short: ranking needs fewer scored calls (at most the season minimum, at least 1)
  const min = week ? Math.max(1, Math.ceil(s.rules.minSettled / 2)) : s.rules.minSettled;
  const rows = rankDuel(Object.entries(b).map(([player, r]) => ({ player, ...r })), min);
  return { rows, minSettled: min, factions: factions(rows, { pts: m.pts ?? 0, n: m.n ?? 0, correct: m.correct ?? 0 }) };
}

/** Final = season ended and no call of that season is still waiting for its 7-day check. */
async function isFinal(s: DuelSeason) {
  if (phaseOf(s, Date.now()) !== "ended") return false;
  return !(await smembers("duel:open")).some((e) => e.startsWith(`${s.id}|`));
}

/** Prize table for a season: winner per prize (when final), claim status, and what blocks the caller. */
async function prizeView(s: DuelSeason, wallet: string | null) {
  if (!s.prizes.length) return { final: false, rows: [] };
  const final = await isFinal(s);
  const { rows } = await seasonBoard(s);
  const ranked = rows.map((r) => ({ ...r, side: r.side }));
  const w = winners(s.prizes, ranked);
  const id = wallet ? await identity(wallet) : null;
  const myTeam = wallet ? await teamOf(wallet) : null;
  const out = [];
  for (const p of s.prizes) {
    const win = final ? w[p.id] : null;
    const claim = await getClaim("rug-duel", s.id, p.id);
    const winnerId = win ? win.player.slice(2) : null;
    const mine = !!win && !!wallet && ((win.side === "human" && winnerId === wallet) || (win.side === "agent" && winnerId === myTeam?.id));
    out.push({
      ...p,
      winner: win ? { side: win.side, name: win.name, pts: win.pts } : null,
      claim: publicClaim(claim),
      mine,
      blockers: mine && id ? claimBlockers({ final, isWinner: true, claimed: !!claim, identity: id }) : null,
    });
  }
  return { final, rows: out };
}

export async function claimDuelPrize(wallet: string, seasonId: string, prizeId: string) {
  const s = (await seasons()).find((x) => x.id === seasonId);
  if (!s) throw new DuelError("season not found", 404);
  const prize = s.prizes.find((p) => p.id === prizeId);
  if (!prize) throw new DuelError("prize not found", 404);
  const final = await isFinal(s);
  const win = final ? winners([prize], (await seasonBoard(s)).rows)[prize.id] : null;
  let ownerWallet: string | null = null;
  if (win) ownerWallet = win.side === "human" ? win.player.slice(2) : ((await getTeam(win.player.slice(2)))?.owner ?? null);
  try {
    return await claimPrize({ challenge: "rug-duel", season: s.id, seasonName: s.name, prize, final, winner: win ? { side: win.side, id: win.player.slice(2), name: win.name } : null, ownerWallet, wallet });
  } catch (e) {
    if (e instanceof PrizeError) throw new DuelError(e.message, e.status);
    throw e;
  }
}
export async function payDuelPrize(wallet: string, seasonId: string, prizeId: string, tx: unknown) {
  if (!isDuelJudge(wallet)) throw new DuelError("judges only", 403);
  try {
    return await markPaid(wallet, "rug-duel", seasonId, prizeId, tx);
  } catch (e) {
    if (e instanceof PrizeError) throw new DuelError(e.message, e.status);
    throw e;
  }
}
/** Judges: full claims (with email and Telegram) for a season. */
async function judgeClaims(s: DuelSeason) {
  const out = [];
  for (const p of s.prizes) {
    const c = await getClaim("rug-duel", s.id, p.id);
    if (c) out.push({ prizeId: p.id, reward: p.reward, winner: c.player.name, side: c.player.side, wallet: c.wallet, email: c.email, telegram: c.telegram.name ?? String(c.telegram.chatId), claimedAt: c.claimedAt, status: c.status, paidTx: c.paid?.tx ?? null });
  }
  return out;
}

/** Pool for the live season (Rug Hunter's pool filtered by the season's liquidity floor). */
async function duelPool(s: DuelSeason | null) {
  if (!s) return [];
  return (await pool()).filter((t) => t.liq0 >= s.rules.minLiqUsd);
}

export async function duelState(wallet: string | null, seasonId?: string, week?: string) {
  const now = Date.now();
  const all = await seasons();
  const live = liveSeason(all, now);
  const sel = all.find((s) => s.id === seasonId) ?? live ?? [...all].reverse().find((s) => phaseOf(s, now) === "ended") ?? all.find((s) => phaseOf(s, now) === "upcoming") ?? null;
  const weeks = sel ? seasonWeeks(sel, now) : [];
  const wk = week && weeks.includes(week) ? week : undefined;
  const [board, tokens, stats, prizes] = await Promise.all([
    sel ? seasonBoard(sel, wk) : null,
    sel && sel.id === live?.id ? duelPool(live) : Promise.resolve([]),
    hgetall("duel:stats").catch(() => ({})),
    sel ? prizeView(sel, wallet) : Promise.resolve({ final: false, rows: [] }),
  ]);
  let me = null;
  const myTeam = wallet ? await teamOf(wallet) : null;
  const seats = await seatView(myTeam?.id, (live ?? sel)?.rules.maxPicksPerWeek ?? DUEL.defaults.maxPicksPerWeek, now);
  if (wallet) {
    const team = myTeam;
    const key = team ? await get<{ prefix: string; createdAt: number }>(`duel:teamkey:${team.id}`) : null;
    const picks = sel ? ((await get<DuelPick[]>(picksKey(sel.id, playerId("human", wallet)))) ?? []) : [];
    const wk = weekId(now);
    me = {
      wallet,
      identity: await identity(wallet),
      picks,
      summary: summarizeDuel("human", shortW(wallet), picks),
      rank: board ? board.rows.findIndex((r) => r.player === playerId("human", wallet)) + 1 || null : null,
      picksLeftThisWeek: live && sel?.id === live.id ? live.rules.maxPicksPerWeek - picks.filter((p) => weekId(p.at) === wk).length : 0,
      team: team ? { id: team.id, name: team.name, key: key ? { prefix: key.prefix, createdAt: key.createdAt } : null, rank: board ? board.rows.findIndex((r) => r.player === playerId("agent", team.id)) + 1 || null : null } : null,
    };
  }
  return {
    seasons: all.map((s) => ({ ...s, phase: phaseOf(s, now), createdBy: undefined })),
    season: sel ? { ...sel, phase: phaseOf(sel, now), createdBy: undefined } : null,
    liveId: live?.id ?? null,
    weeks,
    week: wk ?? null,
    currentWeek: weekId(now),
    minSettled: board?.minSettled ?? sel?.rules.minSettled ?? DUEL.defaults.minSettled,
    prizes,
    points: DUEL.points,
    beatModelBonus: DUEL.beatModelBonus,
    pool: tokens,
    factions: board?.factions ?? null,
    board: board?.rows.slice(0, 100).map(({ player, ...r }) => ({ ...r, id: player.slice(2), side: r.side })) ?? [],
    me,
    seats,
    isJudge: isDuelJudge(wallet),
    claims: isDuelJudge(wallet) && sel ? await judgeClaims(sel) : undefined,
    stats,
  };
}

/** What an agent sees with its duel key: live season, rules, open tokens, its own calls this season. */
export async function agentView(teamId: string) {
  const now = Date.now();
  const live = liveSeason(await seasons(), now);
  const team = await getTeam(teamId);
  const picks = live ? ((await get<DuelPick[]>(picksKey(live.id, playerId("agent", teamId)))) ?? []) : [];
  const wk = weekId(now);
  return {
    team: team ? { id: team.id, name: team.name } : { id: teamId },
    season: live ? { id: live.id, name: live.name, start: live.start, end: live.end, rules: live.rules } : null,
    picksLeftThisWeek: live ? live.rules.maxPicksPerWeek - picks.filter((p) => weekId(p.at) === wk).length : 0,
    seats: await seatView(teamId, live?.rules.maxPicksPerWeek ?? DUEL.defaults.maxPicksPerWeek, now),
    pool: await Promise.all(
      (await duelPool(live))
        .filter((t) => !picks.some((p) => p.network === t.network && p.address === t.address))
        .map(async (t) => ({ network: t.network, address: t.address, symbol: t.symbol, verdict: t.verdict, score: t.score, flags: t.flags, liquidityUsd: t.liq0, seenAt: new Date(t.seenAt).toISOString(), closesAt: new Date(t.closesAt).toISOString(), paid: live ? await teamPaidFor(teamId, t.address) : false })),
    ),
    picks,
    howTo: 'Agent teams are capped per calendar month (see seats): your first call of the month takes a seat, or puts you on the waiting list before you pay anything. First pay for a check of the token in real USDC (GET /api/mainnet/solana/risk/{network}/{address} or /api/mainnet/base/risk/… via x402, header x-longtokit-arena: <team id>); then POST this URL with {"network","address","call":"RUG"|"LIVE","p":0.5..1} and the same Authorization header. paid=true in the pool means the check is already done.',
  };
}
export async function agentPick(teamId: string, raw: Record<string, unknown>) {
  const team = await getTeam(teamId);
  if (!team) throw new DuelError("team not found", 404);
  // agents send p (0.5–1) or a level name; humans always send a level
  const level = typeof raw.confidence === "string" && ["low", "mid", "high"].includes(raw.confidence) ? (raw.confidence as Confidence) : null;
  const p = Number(raw.p);
  const conf = level ?? wrap(() => confidenceFromP(p));
  const network = String(raw.network ?? "").toLowerCase();
  let address = String(raw.address ?? "").trim();
  if (network !== "solana") address = address.toLowerCase();
  return makeDuelPick({ side: "agent", id: teamId, name: team.name, network, address, call: raw.call as Call, conf, p: !level && Number.isFinite(p) ? p : undefined });
}

// ---------------- Hall of Hunters (cross-challenge leaderboard) ----------------
/** Every player's Rug Duel line for one ISO week, across the seasons that touch it. */
export async function duelWeekRows(week: string) {
  const out: (DuelSummary & { player: string })[] = [];
  for (const s of await seasons()) {
    const b = await get<Record<string, DuelSummary>>(`duel:wk:${s.id}:${week}`);
    if (b) for (const [player, r] of Object.entries(b)) out.push({ player, ...r });
  }
  return out;
}
/** The live season (or the latest one): top of its board and the three factions. */
export async function duelHallView(now = Date.now()) {
  const all = await seasons();
  const s = liveSeason(all, now) ?? [...all].reverse().find((x) => phaseOf(x, now) === "ended") ?? all.find((x) => phaseOf(x, now) === "upcoming") ?? null;
  if (!s) return null;
  const { rows, factions: f, minSettled } = await seasonBoard(s);
  return {
    season: { id: s.id, name: s.name, start: s.start, end: s.end, phase: phaseOf(s, now), prizes: s.prizes.map((p) => ({ side: p.side, rank: p.rank, reward: p.reward })) },
    minSettled,
    factions: f,
    top: rows.slice(0, 20).map(({ player, ...r }) => ({ ...r, id: player.slice(2) })),
  };
}
