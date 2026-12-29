import { isEvm, isTokenAddress, networkLabel, normAddr } from "@/core/networks";
import "server-only";
import { HttpError, LimitError } from "./http-error";
import { canFallBack, HAS_CG, HAS_CMC, viaSource, type Source } from "./data-source";
import { cmcDiscover, cmcLaunches, cmcSnapshot } from "./coinmarketcap";
import { getMintFacts, getTop10Pct, SOLANA_RPC_LABEL } from "./solana";
import { getSecondOpinion } from "./second-opinion";
import type { SecondOpinion } from "@/core/second-opinion";
import { createPublicClient, http, type Address } from "viem";
import { sepolia } from "viem/chains";
import SAMPLE_JSON from "../../fixtures/sample-data.json";
import {
  CG_BASE,
  CG_HEADER,
  discoverUrl,
  type DiscoveredToken,
  eligibleFromTrades,
  ETH_NATIVE_NETWORKS,
  parseDiscoveredPools,
  parseSnapshot,
  poolTradesUrl,
  simplePriceUrl,
  tokenInfoUrl,
  tokenUrl,
  topPoolsUrl,
  newPoolsPageUrl,
  trendingPoolsPageUrl,
} from "../../core/coingecko-parse";
import { parseLaunchPools, summarizeLaunches } from "../../core/launch-health";
import { scoreRisk, type TokenSnapshot } from "../../core/risk";
import { sanityCheck } from "../../core/sanity";
import { encodeReport, toOnchainUpdate } from "../../core/report";
import { FEED_ABI, GUARD_ABI, SEPOLIA } from "../chain";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const SAMPLE = SAMPLE_JSON as Record<string, any>;
const API_KEY = (process.env.COINGECKO_API_KEY ?? "").trim();
const ENV_PLAN = ((process.env.COINGECKO_PLAN ?? "").trim().toLowerCase() === "pro" ? "pro" : "demo") as "demo" | "pro";
/** Current plan. Starts from COINGECKO_PLAN, then corrects itself if CoinGecko says the key belongs to the other plan. */
let PLAN: "demo" | "pro" = ENV_PLAN;
/** Live data is available: at least one provider key is set. */
export const LIVE = HAS_CG || HAS_CMC;
const SAMPLE_TIME = Math.floor(Date.parse("2026-12-14T09:00:00Z") / 1000);
const WETH_BASE = "0x4200000000000000000000000000000000000006";

/** Well-known Base long-tail tokens used as defaults (live mode). Unknown/renamed ones simply show an error row. */
export const PRESETS = [
  { network: "base", address: "0x940181a94a35a4569e4529a3cdfb74e38fd98631", symbol: "AERO" },
  { network: "base", address: "0x532f27101965dd16442e59d40670faf5ebb142e4", symbol: "BRETT" },
  { network: "base", address: "0x4ed4e862860bed51a9570b96d89af5e1b0efefed", symbol: "DEGEN" },
];

/** Well-known Solana long-tail/meme mints used as defaults on the Solana tab. */
export const SOLANA_PRESETS = [
  { network: "solana", address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", symbol: "BONK" },
  { network: "solana", address: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", symbol: "WIF" },
  { network: "solana", address: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", symbol: "POPCAT" },
];
const PRESETS_BY_NETWORK: Record<string, { network: string; address: string; symbol: string }[]> = { base: PRESETS, solana: SOLANA_PRESETS };

export const SAMPLE_TOKENS = Object.keys(SAMPLE)
  .filter((k) => k.startsWith("0x"))
  .map((address) => ({ network: "base", address, symbol: SAMPLE[address].token.data.attributes.symbol as string, sample: true }));

export { HttpError };

export const rpc = createPublicClient({
  chain: sepolia,
  transport: http(process.env.SEPOLIA_RPC_URL || process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com", { timeout: 8_000, retryCount: 1 }),
});

// ---------------- CoinGecko client: 60s cache (= CoinGecko's own cache), max 3 in flight, retry on 429 ----------------
const cache = new Map<string, { at: number; data: unknown }>();
const inflight = new Map<string, Promise<unknown>>();
let active = 0;
const queue: (() => void)[] = [];
const acquire = () => (active < 3 ? (active++, Promise.resolve()) : new Promise<void>((r) => queue.push(() => (active++, r()))));
const release = () => {
  active--;
  queue.shift()?.();
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const BASE_OVERRIDE = process.env.COINGECKO_BASE_URL; // testing only (e.g. a local mock)

export async function cg<T = unknown>(url: string, ttlMs = 60_000): Promise<T> {
  const toPlan = (u: string) => u.replace(CG_BASE.demo, CG_BASE[PLAN]).replace(CG_BASE.pro, CG_BASE[PLAN]);
  url = toPlan(url);
  if (!API_KEY) throw new HttpError(400, "COINGECKO_API_KEY is not set on the server (.env.local), so only the sample tokens work.");
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data as T;
  if (inflight.has(url)) return inflight.get(url) as Promise<T>;
  const p = (async () => {
    await acquire();
    try {
      for (let attempt = 0; ; attempt++) {
        const target = BASE_OVERRIDE ? url.replace(CG_BASE[PLAN], BASE_OVERRIDE) : url;
        const res = await fetch(target, { headers: { accept: "application/json", [CG_HEADER[PLAN]]: API_KEY }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
        if (res.status === 429) {
          const why = (await res.text().catch(() => "")).slice(0, 300);
          // plan credits used up: waiting does not help
          if (/monthly|credits?\b|quota/i.test(why)) throw new LimitError("coingecko", "quota", `CoinGecko credits used up. ${why}`);
          // with CoinMarketCap as a fallback one retry is enough
          if (attempt < ((await canFallBack()) ? 1 : 3)) {
            await sleep(1500 * (attempt + 1));
            continue;
          }
          throw new LimitError("coingecko", "rate", `CoinGecko 429: ${why}`);
        }
        if (!res.ok) {
          const body = (await res.text()).slice(0, 300);
          // Wrong root URL for this key's plan: switch plan once and retry (error 10010 = Pro key on the demo URL).
          const wantsPro = PLAN === "demo" && /pro api key|10010/i.test(body);
          const wantsDemo = PLAN === "pro" && /demo api key|10011/i.test(body);
          if ((wantsPro || wantsDemo) && attempt < 3) {
            PLAN = wantsPro ? "pro" : "demo";
            console.warn(`[coingecko] switching to the ${PLAN} API (set COINGECKO_PLAN=${PLAN} in .env to skip this)`);
            url = toPlan(url);
            continue;
          }
          if (res.status === 401 || res.status === 403)
            throw new HttpError(res.status, `CoinGecko rejected the API key (${res.status}). Check COINGECKO_API_KEY and COINGECKO_PLAN=${PLAN} (demo keys start with "CG-" and use api.coingecko.com). ${body}`);
          if (res.status === 404) throw new HttpError(404, `CoinGecko has no onchain data for this token/pool (404). Check the network id and address.`, "coingecko");
          throw new HttpError(res.status, `CoinGecko ${res.status}: ${body}`);
        }
        const data = await res.json();
        cache.set(url, { at: Date.now(), data });
        return data;
      }
    } finally {
      release();
      inflight.delete(url);
    }
  })();
  inflight.set(url, p);
  return p as Promise<T>;
}

const isSample = (a: string) => a.startsWith("0x") && Boolean(SAMPLE[a.toLowerCase()]);

// ---------------- Chainlink ETH/USD (Sepolia) + health check against CoinGecko's live WETH price ----------------
type Eth = { value: number; source: string; updatedAt?: number; at: number; live: boolean };
let ethCache: Eth | null = null;
export async function getEthUsd(): Promise<Eth> {
  if (ethCache && Date.now() - ethCache.at < 60_000) return ethCache;
  try {
    const [[, answer, , updatedAt], dec] = await Promise.all([
      rpc.readContract({ address: SEPOLIA.ethUsdFeed, abi: FEED_ABI, functionName: "latestRoundData" }),
      rpc.readContract({ address: SEPOLIA.ethUsdFeed, abi: FEED_ABI, functionName: "decimals" }),
    ]);
    ethCache = { value: Number(answer) / 10 ** dec, source: `Chainlink ETH/USD ${SEPOLIA.ethUsdFeed} (Sepolia)`, updatedAt: Number(updatedAt), at: Date.now(), live: true };
    return ethCache;
  } catch {
    return { value: SAMPLE.ethUsdFallback as number, source: "fallback $3000 (Sepolia RPC unreachable: set SEPOLIA_RPC_URL)", at: Date.now(), live: false };
  }
}

/** Compares the Sepolia Chainlink feed with CoinGecko's live WETH price, so a drifting testnet feed is visible. */
export async function feedHealth() {
  const eth = await getEthUsd();
  let marketEthUsd: number | null = null;
  if (HAS_CG) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const r = await cg<any>(simplePriceUrl(PLAN, "base", WETH_BASE));
      marketEthUsd = Number(r?.data?.attributes?.token_prices?.[WETH_BASE]) || null;
    } catch {
      marketEthUsd = null;
    }
  }
  const driftBps = marketEthUsd ? Math.round((Math.abs(eth.value - marketEthUsd) / marketEthUsd) * 10_000) : null;
  return { chainlink: eth, marketEthUsd, driftBps, warning: driftBps !== null && driftBps > 150 ? "The Sepolia ETH/USD feed differs from the live market by more than 1.5%. Expect larger deviations on testnet." : null };
}

// ---------------- snapshots ----------------
export async function getSnapshot(network: string, address: string): Promise<TokenSnapshot & { source: string }> {
  address = normAddr(network, address);
  if (isEvm(network) && isSample(address)) {
    const s = SAMPLE[address];
    const snap = parseSnapshot(network, address, s.token, s.info, SAMPLE_TIME);
    // Sample pools were priced at ETH=$3000; rescale to the live Chainlink price so path B stays meaningful onchain.
    const eth = await getEthUsd();
    snap.priceNative = (snap.priceNative * SAMPLE.ethUsdFallback) / eth.value;
    return { ...snap, dataSource: "sample", source: "sample (synthetic)" };
  }
  if (!isTokenAddress(network, address))
    throw new HttpError(400, isEvm(network) ? `"${address}" is not an EVM token address (0x + 40 hex).` : `"${address}" is not a ${networkLabel(network)} token mint (base58, 32–44 characters).`);
  const now = Math.floor(Date.now() / 1000);
  const snap: TokenSnapshot = await viaSource<TokenSnapshot>({
    coingecko: async () => {
      const [tok, info] = await Promise.all([
        cg(tokenUrl(PLAN, network, address)),
        cg(tokenInfoUrl(PLAN, network, address)).catch((e) => {
          if (e instanceof LimitError) throw e; // a verdict without holder and honeypot data would look too good
          return null;
        }),
      ]);
      const s = parseSnapshot(network, address, tok, info, now);
      if (!s.topPoolAddress) throw new HttpError(404, `No DEX pool found for ${s.symbol} on ${network}.`, "coingecko");
      return { ...s, dataSource: "coingecko" };
    },
    coinmarketcap: async () => ({ ...(await cmcSnapshot(network, address)), dataSource: "coinmarketcap" }),
  });
  let source = snap.dataSource === "coinmarketcap" ? "CoinMarketCap DEX API (live)" : `CoinGecko ${PLAN} API (live)`;
  if (network === "solana") source += await enrichSolana(snap);
  return { ...snap, source };
}

/**
 * Solana: overwrite authorities with what the mint account says onchain and add Token-2022 facts.
 * Best effort: if the RPC fails, CoinGecko's mint/freeze authority fields are kept.
 */
async function enrichSolana(snap: TokenSnapshot): Promise<string> {
  const second = getSecondOpinion(snap.address).catch(() => ({ opinion: {} as SecondOpinion, sources: [] as string[] }));
  const rpcPart = await enrichMint(snap);
  const so = await second;
  if (so.opinion.rugcheck || so.opinion.jupiter) snap.secondOpinion = so.opinion;
  return rpcPart + (so.sources.length ? ` + ${so.sources.join(" + ")}` : "");
}

async function enrichMint(snap: TokenSnapshot): Promise<string> {
  try {
    const m = await getMintFacts(snap.address);
    if (!m) return "";
    snap.mintAuthority = m.mintAuthority ? "yes" : "no";
    snap.freezeAuthority = m.freezeAuthority ? "yes" : "no";
    snap.authoritySource = "rpc";
    snap.token2022 =
      m.program === "spl-token-2022"
        ? { extensions: m.extensions, transferFeeBps: m.transferFeeBps, permanentDelegate: !!m.permanentDelegate, transferHook: !!m.transferHookProgram, defaultFrozen: m.defaultFrozen }
        : undefined;
    if (snap.top10HolderPct === null) snap.top10HolderPct = await getTop10Pct(snap.address, m.supply).catch(() => null);
    return ` + ${SOLANA_RPC_LABEL}`;
  } catch {
    return "";
  }
}

export async function analyze(network: string, address: string) {
  const [snap, eth] = await Promise.all([getSnapshot(network, address), getEthUsd()]);
  const risk = scoreRisk(snap);
  // CoinMarketCap gives no pool price in the native coin, so there is no second price path to compare
  const applicable = ETH_NATIVE_NETWORKS.has(network) && snap.dataSource !== "coinmarketcap";
  const sanity = sanityCheck(snap.priceUsd, snap.priceNative, eth.value);
  return { snapshot: snap, risk, chainlinkEthUsd: eth, sanity: { ...sanity, applicable, ok: applicable ? sanity.ok : true } };
}

/** CRE-equivalent payload (LongToOracle.TokenUpdate[]) with observedAt = now. Tokens that fail are reported, not fatal. */
export async function buildReportPayload(tokens: { network: string; address: string }[]) {
  const now = Math.floor(Date.now() / 1000);
  const results = await Promise.allSettled(
    tokens.slice(0, 8).map(async (t) => {
      const s = await getSnapshot(t.network, t.address);
      if (s.dataSource === "coinmarketcap") throw new HttpError(503, "oracle reports need the pool price from CoinGecko, which is out of calls or switched off");
      s.observedAt = now;
      const r = scoreRisk(s);
      return { symbol: s.symbol, update: toOnchainUpdate(s, r), risk: r, source: s.source };
    }),
  );
  const ok = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  const failed = results.flatMap((r, i) => (r.status === "rejected" ? [{ token: tokens[i].address, error: (r.reason as Error).message }] : []));
  if (!ok.length) throw new HttpError(502, `No token could be fetched: ${failed.map((f) => f.error).join(" | ")}`);
  return {
    payload: encodeReport(ok.map((r) => r.update)),
    rows: ok.map((r) => ({ symbol: r.symbol, token: r.update.token, priceUsdE8: r.update.priceUsdE8.toString(), riskScore: r.risk.score, verdict: r.risk.verdict, flags: r.risk.flagNames, source: r.source })),
    failed,
  };
}

export async function getEligible(network: string, address: string, minUsd: number) {
  if (isEvm(network) && isSample(address)) return eligibleFromTrades(SAMPLE[address.toLowerCase()].trades, minUsd);
  const s = await getSnapshot(network, address);
  if (s.dataSource === "coinmarketcap") throw new HttpError(503, "Airdrop eligibility needs CoinGecko pool trades, and CoinGecko is out of calls or switched off.");
  return eligibleFromTrades(await cg(poolTradesUrl(PLAN, network, s.topPoolAddress)), minUsd, { tokenIsBase: s.tokenIsBase, max: 30 });
}

// ---------------- discovery (live) ----------------
export async function discover(network: string, kind: "trending" | "new"): Promise<DiscoveredToken[]> {
  const found = await viaSource({
    coingecko: async () => parseDiscoveredPools(network, await cg(discoverUrl(PLAN, network, kind), 120_000), Math.floor(Date.now() / 1000)),
    coinmarketcap: () => cmcDiscover(network, kind, 20),
  });
  return found.slice(0, 12);
}

/**
 * The N most traded real tokens on a network (CoinGecko "top pools by network", sorted by 24h volume).
 * Majors and stablecoins (SOL, WETH, USDC…) are skipped: they are the other side of the pools, not what users watch.
 * 1–2 CoinGecko calls, cached 10 minutes.
 */
export async function topTokens(network: string, n = 10) {
  if (!["base", "solana"].includes(network)) throw new HttpError(400, "network must be base or solana");
  if (!LIVE) return { live: false, network, tokens: [] as DiscoveredToken[], source: "no data provider key set", updatedAt: Date.now() };
  return viaSource({
    coingecko: () => topFromCoinGecko(network, n),
    // CoinMarketCap: the trending list, ordered by 24h volume
    coinmarketcap: async () => ({
      live: true,
      network,
      tokens: (await cmcDiscover(network, "trending", 50, 10 * 60_000)).sort((a, b) => b.volume24hUsd - a.volume24hUsd).slice(0, n),
      source: "CoinMarketCap DEX · trending tokens by 24h volume",
      updatedAt: Date.now(),
    }),
  });
}
async function topFromCoinGecko(network: string, n: number) {
  const now = Math.floor(Date.now() / 1000);
  const seen = new Set<string>();
  const out: DiscoveredToken[] = [];
  for (let page = 1; page <= 3 && out.length < n; page++) {
    const res = await cg(topPoolsUrl(PLAN, network, page), 10 * 60_000);
    const got = parseDiscoveredPools(network, res, now);
    for (const t of got) if (!seen.has(t.address) && out.length < n) (seen.add(t.address), out.push(t));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (!((res as any)?.data?.length >= 20)) break;
  }
  return { live: true, network, tokens: out, source: "CoinGecko onchain · top pools by 24h volume", updatedAt: Date.now() };
}

export async function tokenLists(network = "base") {
  const samples = network === "base" ? SAMPLE_TOKENS : [];
  if (!LIVE) return { live: false, presets: [], trending: [], newPools: [], samples };
  const [trending, newPools] = await Promise.all([discover(network, "trending").catch(() => []), discover(network, "new").catch(() => [])]);
  return { live: true, presets: PRESETS_BY_NETWORK[network] ?? [], trending, newPools, samples };
}

export async function readGuard(token: Address) {
  const guard = process.env.RUG_GUARD as Address | undefined;
  if (!guard) return null;
  try {
    const [ok, reason] = await rpc.readContract({ address: guard, abi: GUARD_ABI, functionName: "check", args: [token] });
    return { ok, reason, guard };
  } catch (e) {
    return { error: (e as Error).message.split("\n")[0], guard };
  }
}

// ---------------- Rug Radar: score every new + trending pool on a network ----------------
export type RadarRow = {
  kind: "new" | "trending";
  network: string;
  address: string;
  symbol: string;
  poolName: string;
  ageHours: number;
  liquidityUsd: number;
  volume24hUsd: number;
  priceChange24hPct: number;
  score: number;
  verdict: string;
  flags: string[];
  /** market data provider (missing in batches made before v0.5) */
  src?: Source;
};
export type BatchMeta = { id: string; at: number; nextAt: number; size: number; scored: number; hours: number; perDay: number };
const radarCache = new Map<string, { at: number; data: { rows: RadarRow[]; updatedAt: number; note?: string; batch?: BatchMeta } }>();

/** Score one discovered token with the full model (CoinGecko token + info, Solana mint account, second opinion). */
export async function scoreDiscovered(network: string, d: DiscoveredToken, kind: "new" | "trending"): Promise<RadarRow> {
  const s = await getSnapshot(network, d.address);
  const r = scoreRisk(s);
  return {
    kind,
    network,
    address: d.address,
    symbol: s.symbol || d.symbol,
    poolName: d.poolName,
    ageHours: s.poolAgeHours,
    liquidityUsd: s.liquidityUsd,
    volume24hUsd: s.volume24hUsd,
    priceChange24hPct: s.priceChange24hPct,
    score: r.score,
    verdict: r.verdict,
    flags: r.flagNames,
    src: s.dataSource === "coinmarketcap" ? "coinmarketcap" : "coingecko",
  };
}

/** Several CoinGecko pages at once. A page that fails is skipped; when all fail because of the limit, that error is thrown. */
async function cgPages(urls: string[]): Promise<unknown[]> {
  const rs = await Promise.allSettled(urls.map((u) => cg(u, 300_000)));
  const ok = rs.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value] : []));
  const limit = rs.find((r): r is PromiseRejectedResult => r.status === "rejected" && r.reason instanceof LimitError);
  if (!ok.length && limit) throw limit.reason;
  return ok;
}

/**
 * Candidates for a Rug Radar batch: up to `size` unique long-tail tokens, about 70% from the newest pools
 * (up to 7 pages of new_pools) and the rest from trending pools (up to 3 pages). Pages that fail are skipped.
 */
export async function batchCandidates(network: string, size = 100) {
  if (!LIVE) throw new HttpError(400, "No data provider key is set (COINGECKO_API_KEY or COINMARKETCAP_API_KEY), so no batch can be built.");
  const [fresh, hot] = await viaSource<DiscoveredToken[][]>({
    coingecko: async () => {
      const now = Math.floor(Date.now() / 1000);
      const [newPages, hotPages] = await Promise.all([
        cgPages([1, 2, 3, 4, 5, 6, 7].map((p) => newPoolsPageUrl(PLAN, network, p))),
        cgPages([1, 2, 3].map((p) => trendingPoolsPageUrl(PLAN, network, p))),
      ]);
      return [newPages, hotPages].map((ps) => ps.flatMap((r) => parseDiscoveredPools(network, r, now)));
    },
    coinmarketcap: async () => {
      const lists = await Promise.allSettled([cmcDiscover(network, "new", size, 300_000), cmcDiscover(network, "trending", size, 300_000)]);
      if (lists.every((l) => l.status === "rejected")) throw (lists[0] as PromiseRejectedResult).reason;
      return lists.map((l) => (l.status === "fulfilled" ? l.value : []));
    },
  });
  const { mixCandidates } = await import("../../core/batch");
  return mixCandidates(fresh, hot, size);
}

export async function radar(network = "base") {
  const hit = radarCache.get(network);
  if (hit && Date.now() - hit.at < 120_000) return hit.data;
  // A published batch (every 4 h, 100 tokens) is what Rug Radar, the challenges and agents share.
  const fromBatch = await import("./batch").then((m) => m.radarFromBatch(network)).catch(() => null);
  if (fromBatch) {
    radarCache.set(network, { at: Date.now(), data: fromBatch });
    return fromBatch;
  }
  if (!LIVE) return { rows: [] as RadarRow[], updatedAt: Date.now(), note: "Set COINGECKO_API_KEY or COINMARKETCAP_API_KEY for live radar data." };
  const [fresh, hot] = await Promise.all([discover(network, "new").catch(() => []), discover(network, "trending").catch(() => [])]);
  const seen = new Set<string>();
  const picks = [...fresh.slice(0, 10).map((d) => ({ ...d, kind: "new" as const })), ...hot.slice(0, 8).map((d) => ({ ...d, kind: "trending" as const }))].filter(
    (d) => !seen.has(d.address) && seen.add(d.address),
  );
  const settled = await Promise.allSettled(picks.map((d) => scoreDiscovered(network, d, d.kind)));
  const rows = settled.flatMap((x) => (x.status === "fulfilled" ? [x.value] : []));
  const batchNet = (process.env.RADAR_BATCH_NETWORKS ?? "solana,base").split(",").map((x) => x.trim()).includes(network);
  const data = batchNet
    ? { rows, updatedAt: Date.now(), note: "Quick scan of 18 tokens. The 100-token batch for this 4-hour slot is being built and shows here within about a minute." }
    : { rows, updatedAt: Date.now() };
  // short cache while a batch is being built, so the page switches to it quickly
  radarCache.set(network, { at: Date.now() - (batchNet ? 90_000 : 0), data });
  return data;
}

/**
 * Launch health of the newest pools on a network (default Solana), grouped by launchpad / DEX.
 * Up to LAUNCH_PAGES pages of CoinGecko new_pools (20 pools each), cached 5 minutes.
 * A page that fails is skipped, so the study still renders with fewer pools.
 */
const LAUNCH_PAGES = Math.min(10, Math.max(1, Number(process.env.LAUNCH_HEALTH_PAGES ?? 5) || 5));
export async function launchHealth(network = "solana") {
  if (network !== "solana" && network !== "base") throw new HttpError(400, "network must be solana or base");
  const now = Date.now();
  return viaSource<ReturnType<typeof summarizeLaunches> & { pagesLoaded: number; source: string }>({
    coingecko: () => launchesFromCoinGecko(network, now),
    coinmarketcap: async () => {
      const r = await cmcLaunches(network, LAUNCH_PAGES * 20, now);
      if (!r.pools.length) throw new HttpError(502, "CoinMarketCap returned no new tokens.");
      return { ...summarizeLaunches(network, r.pools, now), pagesLoaded: r.pages, source: "CoinMarketCap DEX API · new tokens" };
    },
  });
}
async function launchesFromCoinGecko(network: string, now: number) {
  const ok = await cgPages(Array.from({ length: LAUNCH_PAGES }, (_, i) => newPoolsPageUrl(PLAN, network, i + 1)));
  if (!ok.length) throw new HttpError(502, "CoinGecko returned no new pools (check COINGECKO_API_KEY / plan).");
  return { ...summarizeLaunches(network, parseLaunchPools(network, ok, now), now), pagesLoaded: ok.length, source: "CoinGecko onchain API · new_pools" };
}
