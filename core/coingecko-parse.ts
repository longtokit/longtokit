/**
 * Parse CoinGecko onchain (GeckoTerminal) API responses into a TokenSnapshot.
 * Pure functions: used by both the CRE workflow (WASM) and the Node server.
 *
 * Endpoints used (2 calls per token):
 *   GET /onchain/networks/{network}/tokens/{address}?include=top_pools
 *   GET /onchain/networks/{network}/tokens/{address}/info
 */
import type { TokenSnapshot } from "./risk";
import { isTokenAddress, normAddr } from "./networks";

export const CG_BASE = {
  demo: "https://api.coingecko.com/api/v3/onchain",
  pro: "https://pro-api.coingecko.com/api/v3/onchain",
} as const;

export const CG_HEADER = { demo: "x-cg-demo-api-key", pro: "x-cg-pro-api-key" } as const;

export function tokenUrl(plan: "demo" | "pro", network: string, address: string) {
  return `${CG_BASE[plan]}/networks/${network}/tokens/${address}?include=top_pools`;
}
export function tokenInfoUrl(plan: "demo" | "pro", network: string, address: string) {
  return `${CG_BASE[plan]}/networks/${network}/tokens/${address}/info`;
}
export function poolTradesUrl(plan: "demo" | "pro", network: string, pool: string) {
  return `${CG_BASE[plan]}/networks/${network}/pools/${pool}/trades`;
}
export function discoverUrl(plan: "demo" | "pro", network: string, kind: "trending" | "new") {
  return `${CG_BASE[plan]}/networks/${network}/${kind === "new" ? "new_pools" : "trending_pools"}?include=base_token,quote_token`;
}
/** Top pools on a network (20 per page), most traded first: where the established tokens of a chain are. */
export function topPoolsUrl(plan: "demo" | "pro", network: string, page = 1) {
  return `${CG_BASE[plan]}/networks/${network}/pools?include=base_token,quote_token&sort=h24_volume_usd_desc&page=${page}`;
}
/** Trending pools on a network (20 per page), for Rug Radar batches. */
export function trendingPoolsPageUrl(plan: "demo" | "pro", network: string, page = 1) {
  return `${CG_BASE[plan]}/networks/${network}/trending_pools?include=base_token,quote_token&page=${page}`;
}
/** Newest pools on a network (20 per page) with base token and DEX, for the launch-health study. */
export function newPoolsPageUrl(plan: "demo" | "pro", network: string, page = 1) {
  return `${CG_BASE[plan]}/networks/${network}/new_pools?include=base_token,quote_token,dex&page=${page}`;
}
export function simplePriceUrl(plan: "demo" | "pro", network: string, address: string) {
  return `${CG_BASE[plan]}/simple/networks/${network}/token_price/${address}`;
}

const num = (v: unknown): number => {
  if (v === null || v === undefined || v === "") return 0;
  const n = typeof v === "number" ? v : Number.parseFloat(String(v));
  return Number.isFinite(n) ? n : 0;
};
const numOrNull = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : num(v));
const triState = (v: unknown): "yes" | "no" | "unknown" => (v === "yes" || v === true ? "yes" : v === "no" || v === false ? "no" : "unknown");
/** Authorities may come as "yes"/"no" or as the authority's address. */
const authState = (v: unknown): "yes" | "no" | "unknown" =>
  typeof v === "string" && v.length >= 32 ? "yes" : typeof v === "string" && /^(none|null|renounced)$/i.test(v) ? "no" : triState(v);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

export function parseSnapshot(network: string, address: string, tokenRes: Json, infoRes: Json, nowSec: number): TokenSnapshot {
  const t = tokenRes?.data?.attributes ?? {};
  const info = infoRes?.data?.attributes ?? {};
  const addr = normAddr(network, address);

  // pick the deepest pool from `included`
  const pools: Json[] = (tokenRes?.included ?? []).filter((x: Json) => x?.type === "pool");
  pools.sort((a: Json, b: Json) => num(b.attributes?.reserve_in_usd) - num(a.attributes?.reserve_in_usd));
  const pool = pools[0];
  const pa = pool?.attributes ?? {};
  const baseId: string = pool?.relationships?.base_token?.data?.id ?? "";
  const isBase = baseId.endsWith(`_${addr}`) || baseId.toLowerCase().endsWith(`_${addr.toLowerCase()}`);
  const priceNative = num(isBase ? pa.base_token_price_native_currency : pa.quote_token_price_native_currency);
  const created = pa.pool_created_at ? Date.parse(pa.pool_created_at) / 1000 : nowSec;
  const tx = pa.transactions?.h24 ?? {};

  const top10 = info.holders?.distribution_percentage?.top_10;

  return {
    network,
    address: addr,
    symbol: String(t.symbol ?? info.symbol ?? "?"),
    priceUsd: num(t.price_usd),
    priceNative,
    liquidityUsd: num(pa.reserve_in_usd ?? t.total_reserve_in_usd),
    volume24hUsd: num(t.volume_usd?.h24 ?? pa.volume_usd?.h24),
    priceChange24hPct: num(pa.price_change_percentage?.h24),
    poolAgeHours: Math.max(0, (nowSec - created) / 3600),
    buys24h: num(tx.buys),
    sells24h: num(tx.sells),
    holderCount: numOrNull(info.holders?.count),
    top10HolderPct: numOrNull(top10),
    gtScore: numOrNull(info.gt_score),
    isHoneypot: triState(info.is_honeypot),
    mintAuthority: authState(info.mint_authority),
    freezeAuthority: network === "solana" ? authState(info.freeze_authority) : undefined,
    authoritySource: "coingecko",
    topPoolAddress: String(pa.address ?? (pool?.id ?? "").split("_").pop() ?? ""),
    tokenIsBase: pool ? isBase : undefined,
    observedAt: nowSec,
  };
}

/**
 * Idea #8 — eligible addresses = unique wallets that BOUGHT the token on its top pool with >= minUsd.
 * If the token is the pool's quote token, a pool "sell" (of the base token) is a buy of our token.
 * Deterministic: ranked by total qualifying buy volume (desc), then address; capped at `max` for onchain gas.
 */
export function eligibleFromTrades(tradesRes: Json, minUsd: number, opts: { tokenIsBase?: boolean; max?: number } = {}): string[] {
  const buyKind = opts.tokenIsBase === false ? "sell" : "buy";
  const vol = new Map<string, number>();
  for (const tr of tradesRes?.data ?? []) {
    const a = tr?.attributes ?? {};
    const v = num(a.volume_in_usd);
    if (a.kind === buyKind && v >= minUsd && typeof a.tx_from_address === "string" && /^0x[0-9a-fA-F]{40}$/.test(a.tx_from_address)) {
      const k = a.tx_from_address.toLowerCase();
      vol.set(k, (vol.get(k) ?? 0) + v);
    }
  }
  return [...vol.entries()]
    .sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))
    .slice(0, opts.max ?? 150)
    .map(([k]) => k)
    .sort();
}

/** Major / quote assets: never the "long-tail" side of a pool. */
export const MAJOR_SYMBOLS = new Set(["SOL", "WSOL", "JITOSOL", "MSOL", "JUPSOL", "BSOL", "USDS", "PYUSD", "WETH", "ETH", "USDC", "USDBC", "USDT", "DAI", "WBTC", "CBBTC", "CBETH", "WSTETH", "SOL", "WSOL", "EURC"]);

/** Networks whose native coin is ETH: the only ones where pool price (native) × Chainlink ETH/USD makes sense. */
export const ETH_NATIVE_NETWORKS = new Set(["eth", "base", "arbitrum", "optimism", "zksync", "linea", "scroll", "blast", "unichain", "ink", "zora"]);

export interface DiscoveredToken {
  network: string;
  address: string;
  symbol: string;
  name: string;
  pool: string;
  poolName: string;
  liquidityUsd: number;
  volume24hUsd: number;
  priceChange24hPct: number;
  poolAgeHours: number;
  /** USD price of the picked token, from the pool (0 when CoinGecko has none). */
  priceUsd?: number;
}

/** Parse /networks/{network}/trending_pools or /new_pools (with include=base_token,quote_token) into the long-tail token of each pool. */
export function parseDiscoveredPools(network: string, res: Json, nowSec: number): DiscoveredToken[] {
  const tokens = new Map<string, Json>();
  for (const inc of res?.included ?? []) if (inc?.type === "token") tokens.set(inc.id, inc.attributes ?? {});
  const out: DiscoveredToken[] = [];
  const seen = new Set<string>();
  for (const p of res?.data ?? []) {
    const pa = p?.attributes ?? {};
    const baseId: string = p?.relationships?.base_token?.data?.id ?? "";
    const quoteId: string = p?.relationships?.quote_token?.data?.id ?? "";
    const base = tokens.get(baseId) ?? {};
    const quote = tokens.get(quoteId) ?? {};
    const baseIsMajor = MAJOR_SYMBOLS.has(String(base.symbol ?? "").toUpperCase());
    const pickId = baseIsMajor ? quoteId : baseId;
    const pick = baseIsMajor ? quote : base;
    const address = normAddr(network, String(pick.address ?? pickId.slice(network.length + 1)));
    if (!isTokenAddress(network, address) || seen.has(address) || MAJOR_SYMBOLS.has(String(pick.symbol ?? "").toUpperCase())) continue;
    seen.add(address);
    const created = pa.pool_created_at ? Date.parse(pa.pool_created_at) / 1000 : nowSec;
    out.push({
      network,
      address,
      symbol: String(pick.symbol ?? "?"),
      name: String(pick.name ?? ""),
      pool: String(pa.address ?? ""),
      poolName: String(pa.name ?? ""),
      liquidityUsd: num(pa.reserve_in_usd),
      volume24hUsd: num(pa.volume_usd?.h24),
      priceChange24hPct: num(pa.price_change_percentage?.h24),
      poolAgeHours: Math.max(0, (nowSec - created) / 3600),
      priceUsd: num(baseIsMajor ? pa.quote_token_price_usd : pa.base_token_price_usd),
    });
  }
  return out;
}
