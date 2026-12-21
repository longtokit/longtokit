// Public usage numbers, split by tier: "testnet" (devnet / Sepolia payments) and "mainnet" (real money).
// Redis budget: ~2 commands per check; unique counts (BLOCK mints, clients, payers) cost extra writes only the first time.
import "server-only";
import type { NextRequest } from "next/server";
import { get, hgetall, hincr, sadd, set, srem, STORE_KIND } from "./store";
import { allUsers } from "./users";
import { contestOf, minus, type Contest } from "@/core/contest";
export { contestOf, minus, type Contest };

export type Surface = "ui" | "free_api" | "paid_api" | "quote" | "radar";
export type Tier = "testnet" | "mainnet";
const day = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

// CAIP-2 networks that move real money
const MAINNETS = new Set(["solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp", "eip155:1", "eip155:8453", "eip155:42161", "eip155:10", "eip155:137"]);
export const tierOfNetwork = (caip: string): Tier => (MAINNETS.has(caip) ? "mainnet" : "testnet");

/** Free (unpaid) usage is filed under the tier the server currently charges on; STATS_TIER overrides. */
let serverTier: Tier | null = null;
async function currentTier(): Promise<Tier> {
  if (serverTier) return serverTier;
  const env = (process.env.STATS_TIER ?? "").trim();
  if (env === "mainnet" || env === "testnet") return (serverTier = env);
  const { paymentOptions } = await import("./x402");
  return (serverTier = paymentOptions().some((o) => tierOfNetwork(o.network) === "mainnet") ? "mainnet" : "testnet");
}

function client(req: NextRequest): { kind: string; id: string | null } {
  const c = (req.headers.get("x-longtokit-client") ?? "").toLowerCase();
  const id = (req.headers.get("x-longtokit-client-id") ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 64) || null;
  if (["mcp", "sak", "sdk"].includes(c)) return { kind: c, id };
  return { kind: req.headers.get("referer")?.includes(req.headers.get("host") ?? "\u0000") ? "web" : "api", id: null };
}

const K = (tier: Tier) => ({ day: `stats:${tier}:day:${day()}`, total: `stats:${tier}:total` });

// ---- Challenges: usage that comes from a contest is ALSO written to a separate "contest" bucket ----
// so /stats can show organic = all − contest. Grant reviewers see what real users did vs what a contest pushed.
const CK = (tier: Tier) => ({ day: `stats:${tier}:contest:day:${day()}`, total: `stats:${tier}:contest:total` });
/** Contest counters: same fields as the main ones, plus "@src|<contest>" per source. Uniques use their own sets. */
async function trackContest(tier: Tier, contest: Contest, add: Record<string, number>, uniques: { set: string; field: string; member: string }[]) {
  const k = CK(tier);
  const plain = Object.fromEntries(Object.entries(add).filter(([f]) => !f.startsWith("#")));
  const d: Record<string, number> = { ...plain, [`@src|${contest}`]: 1 };
  const tot: Record<string, number> = { ...plain, [`@src|${contest}`]: 1 };
  for (const u of uniques) {
    if (await sadd(`stats:${tier}:contest:${u.set}:${day()}`, u.member)) d[u.field] = 1;
    if (await sadd(`stats:${tier}:contest:${u.set}:all`, u.member)) tot[u.field] = (tot[u.field] ?? 0) + 1;
  }
  await Promise.all([hincr(k.day, d), hincr(k.total, tot)]);
}

/** Fire-and-forget: never slows down or breaks the request. */
export function track(req: NextRequest, surface: Surface, verdict?: string, extra: Record<string, number> = {}, mint?: string) {
  (async () => {
    const tier = await currentTier();
    const k = K(tier);
    const c = client(req);
    const field = [surface, c.kind, (verdict ?? "-").toLowerCase(), Object.keys(extra)[0] ?? "-"].join("|");
    const add: Record<string, number> = { [field]: 1 };
    // unique BLOCK mints per day / all time
    if (verdict === "BLOCK" && mint) {
      if (await sadd(`stats:${tier}:blockset:${day()}`, mint)) add["#ublock"] = 1;
      if (await sadd(`stats:${tier}:blockset:all`, mint)) await hincr(k.total, { "#ublock": 1 });
    }
    // distinct integrations (MCP / plugin / SDK installs, by anonymous client id)
    if (c.id) {
      if (await sadd(`stats:${tier}:clients:${day()}`, `${c.kind}:${c.id}`)) add[`#uclient_${c.kind}`] = 1;
      if (await sadd(`stats:${tier}:clients:all`, `${c.kind}:${c.id}`)) await hincr(k.total, { [`#uclient_${c.kind}`]: 1 });
    }
    await Promise.all([hincr(k.day, add), hincr(k.total, { [field]: 1 })]);
    const contest = contestOf(req.headers);
    if (contest) {
      const uniques = [
        ...(verdict === "BLOCK" && mint ? [{ set: "blockset", field: "#ublock", member: mint }] : []),
        ...(c.id ? [{ set: "clients", field: `#uclient_${c.kind}`, member: `${c.kind}:${c.id}` }] : []),
      ];
      await trackContest(tier, contest, { [field]: 1 }, uniques);
    }
  })().catch(() => undefined);
}

/** Called after a SUCCESSFUL x402 settlement (see lib/server/x402.ts). */
export function trackPayment(p: { network: string; amountMicro: number; payer?: string; service: string; contest?: Contest | null }) {
  (async () => {
    const tier = tierOfNetwork(p.network);
    const k = K(tier);
    const fam = p.network.startsWith("solana:") ? "solana" : "evm";
    const add: Record<string, number> = { [`$paid|${fam}`]: 1, [`$usdc_micro|${fam}`]: p.amountMicro, [`$svc|${p.service}`]: 1 };
    const tot: Record<string, number> = { ...add };
    if (p.payer) {
      if (await sadd(`stats:${tier}:payers:all`, `${fam}:${p.payer}`)) tot["#upayer"] = 1;
    }
    await Promise.all([hincr(k.day, add), hincr(k.total, tot)]);
    if (p.contest) await trackContest(tier, p.contest, add, p.payer ? [{ set: "payers", field: "#upayer", member: `${fam}:${p.payer}` }] : []);
  })().catch(() => undefined);
}

/** Watchlists linked to Telegram (global, not per tier). */
export async function trackTelegram(address: string, linked: boolean) {
  const changed = linked ? await sadd("stats:tg:linked", address) : await srem("stats:tg:linked", address);
  if (changed) await hincr("stats:global", { telegram: linked ? 1 : -1 });
}

/** Expand composite fields into the flat counters the UI reads. */
function expand(h: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (k: string, n: number) => (out[k] = (out[k] ?? 0) + n);
  for (const [f, n] of Object.entries(h)) {
    if (f.startsWith("#")) {
      add(f.slice(1), n); // ublock, uclient_mcp, upayer …
      if (f.startsWith("#uclient_")) add("uclients", n);
      continue;
    }
    if (f.startsWith("@")) {
      const [kind, x] = f.slice(1).split("|");
      if (kind === "src") add(`src_${x}`, n); // checks + payments that came from each contest
      continue;
    }
    if (f.startsWith("$")) {
      const [kind, x] = f.slice(1).split("|");
      if (kind === "paid") (add("paid", n), add(`paid_${x}`, n));
      else if (kind === "usdc_micro") (add("usdc_micro", n), add(`usdc_micro_${x}`, n));
      else if (kind === "svc") add(`svc_${x}`, n);
      continue;
    }
    const [surface, via, verdict, extra] = f.split("|");
    if (!surface || via === undefined) continue;
    add(`s_${surface}`, n);
    if (surface !== "radar") (add("checks", n), add(`via_${via}`, n));
    if (verdict && verdict !== "-") add(`v_${verdict}`, n);
    if (extra && extra !== "-") add(extra, n);
  }
  return out;
}

/** Game-side numbers for /stats (Rug Hunter picks, Arena teams). Read only when /stats is rebuilt (every 15 min). */
async function challengeNumbers() {
  const [rh, teams, duel] = await Promise.all([
    hgetall("rh:stats").catch(() => ({}) as Record<string, number>),
    import("./store").then((m) => m.smembers("arena:teams")).catch(() => [] as string[]),
    hgetall("duel:stats").catch(() => ({}) as Record<string, number>),
  ]);
  return {
    rugHunter: { players: rh.players ?? 0, picks: rh.picks ?? 0, settled: rh.settled ?? 0, beats: rh.beats ?? 0 },
    arena: { teams: teams.length },
    rugDuel: { players: duel.players ?? 0, picks: duel.picks ?? 0, human: duel.human ?? 0, agent: duel.agent ?? 0 },
  };
}

let cache: { at: number; v: unknown } | null = null;
const TTL = 15 * 60_000;
/** Both tiers, 30 days each; cached in memory and in the store (shared by all instances) for 15 minutes. */
export async function readStats(days = 30) {
  if (cache && Date.now() - cache.at < TTL) return cache.v;
  const shared = await get<{ at: number; v: unknown }>("stats:cache").catch(() => null);
  if (shared && Date.now() - shared.at < TTL) return (cache = shared).v;
  const dates = Array.from({ length: days }, (_, i) => day(Date.now() - (days - 1 - i) * 864e5));
  const tier = async (t: Tier) => {
    const [total, perDay, cTotal, cPerDay] = await Promise.all([
      hgetall(`stats:${t}:total`),
      Promise.all(dates.map((d) => hgetall(`stats:${t}:day:${d}`))),
      hgetall(`stats:${t}:contest:total`),
      Promise.all(dates.map((d) => hgetall(`stats:${t}:contest:day:${d}`))),
    ]);
    const all = { total: expand(total), days: dates.map((d, i) => ({ date: d, ...expand(perDay[i]) })) };
    const contest = { total: expand(cTotal), days: dates.map((d, i) => ({ date: d, ...expand(cPerDay[i]) })) };
    const organic = { total: minus(all.total, contest.total), days: all.days.map((d, i) => ({ date: d.date, ...minus(d, contest.days[i]) })) };
    // total/days stay "all" so older readers (e.g. /pitch before this change) keep working
    return { ...all, contest, organic };
  };
  const [testnet, mainnet, users, global, challenges] = await Promise.all([tier("testnet"), tier("mainnet"), allUsers(), hgetall("stats:global"), challengeNumbers()]);
  const v = { tiers: { testnet, mainnet }, currentTier: await currentTier(), accounts: { phantom: users.length, telegram: global.telegram ?? 0 }, challenges, store: STORE_KIND, at: Date.now() };
  cache = { at: Date.now(), v };
  await set("stats:cache", cache, 1200).catch(() => undefined);
  return v;
}
