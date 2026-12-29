/**
 * Parse CoinMarketCap DEX API responses into the same shapes as coingecko-parse.ts.
 * Pure functions (no I/O). Field names: coinmarketcap.com/api/documentation/pro-api-reference/~schemas
 *
 *   GET  /v1/dex/token?platform&address                      TokenDetailDTO
 *   GET  /v1/dex/security/detail?platformName&address        TokenSecurityResponseDTO[]
 *   GET  /v1/dex/holders/trend/list?platform&tokenAddress    HolderTrendVO[]
 *   POST /v1/dex/new/list, /v1/dex/tokens/trending/list      { leaderboardList: TokenLeaderboardDTO[] }
 *
 * What CoinMarketCap does not give: GT Score (the LOW_GT_SCORE flag cannot fire) and the pool price in the
 * network's native coin (so the Chainlink cross-check does not apply).
 */
import type { TokenSnapshot } from "./risk";
import { MAJOR_SYMBOLS, type DiscoveredToken } from "./coingecko-parse";
import { LAUNCH_THRESHOLDS, type LaunchPool } from "./launch-health";
import { isTokenAddress, normAddr } from "./networks";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

/** LongToKit network id → CoinMarketCap platform name. */
export const CMC_PLATFORM: Record<string, string> = { solana: "solana", base: "base", eth: "ethereum", arbitrum: "arbitrum", polygon_pos: "polygon" };

const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number.parseFloat(String(v));
  return Number.isFinite(n) ? n : null;
};
const num = (v: unknown) => numOrNull(v) ?? 0;

/** Timestamps come as numbers or strings, in ms (documented), seconds, or ISO. Returns unix seconds, or null. */
export function cmcTime(v: unknown): number | null {
  if (v === null || v === undefined || v === "" || v === 0 || v === "0") return null;
  const n = Number(v);
  if (Number.isFinite(n)) return n <= 0 ? null : n > 1e11 ? n / 1000 : n;
  const d = Date.parse(String(v));
  return Number.isFinite(d) ? d / 1000 : null;
}

const window = (t: Json, tp: string): Json => (t?.sts ?? []).find((s: Json) => String(s?.tp ?? "").toLowerCase() === tp) ?? {};

type Tri = "yes" | "no" | "unknown";
/** "Non-mintable" / "Safe" → no, "Mintable" / "Risk" → yes, anything unrecognised → unknown. */
export function cmcStatus(v: unknown): Tri {
  const s = String(v ?? "").trim().toLowerCase();
  if (!s || /unknown|n\/a|undetect|pending/.test(s)) return "unknown";
  if (/^(non|not|no\b|un|safe|false|0$|pass|disabled|renounced|revoked)/.test(s)) return "no";
  if (/^(yes|true|1$|risk|danger|warn|high|honeypot|mintable|freezable|enabled|active|detected|unsafe)/.test(s)) return "yes";
  return "unknown";
}
const either = (...xs: Tri[]): Tri => (xs.includes("yes") ? "yes" : xs.includes("no") ? "no" : "unknown");
function ruleHit(sec: Json, re: RegExp): Tri {
  const hits = (sec?.securityItems ?? []).filter((i: Json) => re.test(`${i?.code ?? ""} ${i?.riskCode ?? ""}`));
  return hits.some((i: Json) => i.isHit === true) ? "yes" : hits.some((i: Json) => i.isHit === false) ? "no" : "unknown";
}

/**
 * Share of supply held by the 10 largest holders, in percent. The unit of holdingRatioOfTop10 is not documented,
 * so it is checked against totalBalanceOfTop10 / total supply; without that, values up to 1 are read as a fraction.
 */
export function cmcTop10Pct(trend: Json, totalSupply: unknown): number | null {
  const rows: Json[] = Array.isArray(trend) ? trend : [];
  const row = [...rows].sort((a, b) => (cmcTime(b?.ts) ?? 0) - (cmcTime(a?.ts) ?? 0))[0];
  const ratio = numOrNull(row?.holdingRatioOfTop10);
  if (ratio === null || ratio < 0) return null;
  const supply = num(totalSupply);
  const held = numOrNull(row?.totalBalanceOfTop10);
  const byBalance = held !== null && supply > 0 ? (held / supply) * 100 : null;
  const pct =
    byBalance !== null && byBalance > 0 && byBalance <= 110
      ? Math.abs(ratio * 100 - byBalance) <= Math.abs(ratio - byBalance) ? ratio * 100 : ratio
      : ratio <= 1 ? ratio * 100 : ratio;
  return Math.min(100, Math.round(pct * 100) / 100);
}

export function parseCmcSnapshot(network: string, address: string, token: Json, security: Json, trend: Json, nowSec: number): TokenSnapshot {
  const t = token ?? {};
  const addr = normAddr(network, address);
  const sec = Array.isArray(security) ? security[0] : security;
  const pools: Json[] = [...(t.pls ?? [])].sort((a: Json, b: Json) => num(b?.liqUsd) - num(a?.liqUsd));
  const pool = pools[0];
  const day = window(t, "24h");
  const base = pool ? (Number(pool.bidx) === 1 ? pool.t1 : pool.t0) : undefined;
  const created = cmcTime(pool?.pubAt) ?? cmcTime(t.fpct) ?? cmcTime(t.lchAt) ?? cmcTime(t.pubAt) ?? nowSec;
  return {
    network,
    address: addr,
    symbol: String(t.sym ?? "?"),
    priceUsd: num(t.p),
    priceNative: 0,
    // same meaning as with CoinGecko: the deepest pool, not the sum of all pools
    liquidityUsd: numOrNull(pool?.liqUsd) ?? num(t.liqUsd),
    volume24hUsd: numOrNull(day.vu) ?? num(pool?.v24),
    priceChange24hPct: num(day.pc),
    poolAgeHours: Math.max(0, (nowSec - created) / 3600),
    buys24h: num(day.nb),
    sells24h: num(day.ns),
    holderCount: numOrNull(t.hld),
    top10HolderPct: cmcTop10Pct(trend, t.ts),
    gtScore: null,
    isHoneypot: network === "solana" ? "unknown" : either(cmcStatus(sec?.evmDisplay?.honeypotStatus), ruleHit(sec, /honeypot/i)),
    mintAuthority: either(cmcStatus(sec?.solanaDisplay?.mintableStatus), ruleHit(sec, /mintable/i)),
    freezeAuthority: network === "solana" ? either(cmcStatus(sec?.solanaDisplay?.freezableStatus), ruleHit(sec, /free?zable/i)) : undefined,
    authoritySource: "coinmarketcap",
    topPoolAddress: String(pool?.addr ?? ""),
    tokenIsBase: base?.addr ? normAddr(network, String(base.addr)) === addr : undefined,
    observedAt: nowSec,
  };
}

const list = (res: Json): Json[] => res?.leaderboardList ?? (Array.isArray(res) ? res : []);

export function parseCmcDiscovered(network: string, res: Json, nowSec: number): DiscoveredToken[] {
  const out: DiscoveredToken[] = [];
  const seen = new Set<string>();
  for (const x of list(res)) {
    const address = normAddr(network, String(x?.addr ?? ""));
    const symbol = String(x?.sym ?? "?");
    if (!isTokenAddress(network, address) || seen.has(address) || MAJOR_SYMBOLS.has(symbol.toUpperCase())) continue;
    seen.add(address);
    const day = window(x, "24h");
    const created = cmcTime(x.pubAt) ?? cmcTime(x.lchAt) ?? nowSec;
    out.push({
      network,
      address,
      symbol,
      name: String(x.n ?? ""),
      pool: "",
      poolName: symbol,
      liquidityUsd: num(x.liqUsd),
      volume24hUsd: numOrNull(x.v24h) ?? num(day.vu),
      priceChange24hPct: numOrNull(day.pc) ?? num(x.ch24h),
      poolAgeHours: Math.max(0, (nowSec - created) / 3600),
      priceUsd: num(x.p),
    });
  }
  return out;
}

/** New tokens as launch-health rows (one row per token, grouped by launchpad or DEX). */
export function parseCmcLaunches(network: string, pages: Json[], nowMs: number): LaunchPool[] {
  const t = LAUNCH_THRESHOLDS;
  const seen = new Set<string>();
  const out: LaunchPool[] = [];
  for (const x of pages.flatMap(list)) {
    const address = normAddr(network, String(x?.addr ?? ""));
    if (!isTokenAddress(network, address) || seen.has(address)) continue;
    seen.add(address);
    const day = window(x, "24h");
    const hour = window(x, "1h");
    const buys = num(day.nb);
    const sells = num(day.ns);
    const liquidityUsd = num(x.liqUsd);
    const volume24hUsd = numOrNull(x.v24h) ?? num(day.vu);
    const priceChangePct = numOrNull(hour.pc) ?? numOrNull(day.pc) ?? num(x.ch24h);
    const ageMinutes = Math.max(0, (nowMs / 1000 - (cmcTime(x.pubAt) ?? cmcTime(x.lchAt) ?? nowMs / 1000)) / 60);
    const thin = liquidityUsd < t.thinLiquidityUsd;
    const oneWay = buys >= t.oneWayMinBuys && sells === 0;
    const dumped = priceChangePct <= t.dumpPct;
    const dead = ageMinutes >= 60 && volume24hUsd < t.deadVolumeUsd;
    out.push({
      pool: address,
      name: String(x.sym ?? "?"),
      dex: String(x.tsrc || x.pdex || "unknown").toLowerCase().replace(/[.\s]+/g, "-"),
      baseSymbol: String(x.sym ?? "?"),
      baseAddress: address,
      ageMinutes, liquidityUsd, volume24hUsd, buys24h: buys, sells24h: sells, priceChangePct,
      thin, oneWay, dumped, dead,
      healthy: !thin && !oneWay && !dumped && !dead,
    });
  }
  return out;
}
