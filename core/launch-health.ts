/**
 * Launch health: what the newest pools on a network look like, grouped by launchpad / DEX.
 * Pure TypeScript (no I/O). Input: one or more pages of CoinGecko
 *   GET /onchain/networks/{network}/new_pools?include=base_token,quote_token,dex
 * Output: per-DEX and overall shares of thin, one-way (buys but no sells), dumped and dead pools.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

export const LAUNCH_THRESHOLDS = {
  /** below this reserve a pool can be drained by one wallet */
  thinLiquidityUsd: 10_000,
  /** buys without a single sell = sells are blocked or nobody can exit */
  oneWayMinBuys: 10,
  /** price change since launch window at or below this = dumped */
  dumpPct: -50,
  /** 24h volume below this = nobody trades it any more */
  deadVolumeUsd: 100,
} as const;

export interface LaunchPool {
  pool: string;
  name: string;
  dex: string;
  baseSymbol: string;
  baseAddress: string;
  ageMinutes: number;
  liquidityUsd: number;
  volume24hUsd: number;
  buys24h: number;
  sells24h: number;
  priceChangePct: number;
  thin: boolean;
  oneWay: boolean;
  dumped: boolean;
  dead: boolean;
  healthy: boolean;
}

export interface LaunchGroup {
  dex: string;
  label: string;
  pools: number;
  medianLiquidityUsd: number;
  medianAgeMinutes: number;
  thinPct: number;
  oneWayPct: number;
  dumpedPct: number;
  deadPct: number;
  healthyPct: number;
}

export interface LaunchHealth {
  network: string;
  sample: number;
  windowMinutes: number;
  overall: LaunchGroup;
  groups: LaunchGroup[];
  worst: LaunchPool[];
  headline: string;
  thresholds: typeof LAUNCH_THRESHOLDS;
  generatedAt: number;
}

const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number.parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};

const DEX_LABELS: Record<string, string> = {
  "pump-fun": "pump.fun bonding curve",
  pumpswap: "PumpSwap",
  "raydium-launchlab": "Raydium LaunchLab / LetsBonk",
  raydium: "Raydium AMM",
  "raydium-clmm": "Raydium CLMM",
  "raydium-cpmm": "Raydium CPMM",
  "meteora-dbc": "Meteora DBC launchpads",
  meteora: "Meteora DLMM",
  "meteora-damm-v2": "Meteora DAMM v2",
  orca: "Orca",
  moonshot: "Moonshot",
  "boop-fun": "boop.fun",
};
export const dexLabel = (id: string) =>
  DEX_LABELS[id] ?? id.replace(/^solana[-_]/, "").replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const share = (xs: LaunchPool[], f: (p: LaunchPool) => boolean) => (xs.length ? Math.round((xs.filter(f).length / xs.length) * 1000) / 10 : 0);

export function parseLaunchPools(network: string, pages: Json[], nowMs: number): LaunchPool[] {
  const t = LAUNCH_THRESHOLDS;
  const seen = new Set<string>();
  const out: LaunchPool[] = [];
  for (const res of pages) {
    const tokens = new Map<string, Json>();
    for (const inc of res?.included ?? []) if (inc?.type === "token") tokens.set(inc.id, inc.attributes ?? {});
    for (const p of res?.data ?? []) {
      const a = p?.attributes ?? {};
      const addr = String(a.address ?? "");
      if (!addr || seen.has(addr)) continue;
      seen.add(addr);
      const dex = String(p?.relationships?.dex?.data?.id ?? "unknown");
      const baseId = String(p?.relationships?.base_token?.data?.id ?? "");
      const base = tokens.get(baseId) ?? {};
      const created = a.pool_created_at ? Date.parse(a.pool_created_at) : nowMs;
      const tx = a.transactions?.h24 ?? {};
      const buys = num(tx.buys);
      const sells = num(tx.sells);
      const liq = num(a.reserve_in_usd);
      const vol = num(a.volume_usd?.h24);
      // newest pools: h1 is the most meaningful window; fall back to h24
      const chg = a.price_change_percentage?.h1 != null ? num(a.price_change_percentage.h1) : num(a.price_change_percentage?.h24);
      const ageMinutes = Math.max(0, (nowMs - created) / 60_000);
      const thin = liq < t.thinLiquidityUsd;
      const oneWay = buys >= t.oneWayMinBuys && sells === 0;
      const dumped = chg <= t.dumpPct;
      const dead = ageMinutes >= 60 && vol < t.deadVolumeUsd;
      out.push({
        pool: addr,
        name: String(a.name ?? ""),
        dex,
        baseSymbol: String(base.symbol ?? String(a.name ?? "?").split(" / ")[0]),
        baseAddress: String(base.address ?? baseId.slice(network.length + 1)),
        ageMinutes,
        liquidityUsd: liq,
        volume24hUsd: vol,
        buys24h: buys,
        sells24h: sells,
        priceChangePct: chg,
        thin,
        oneWay,
        dumped,
        dead,
        healthy: !thin && !oneWay && !dumped && !dead,
      });
    }
  }
  return out;
}

function group(dex: string, label: string, ps: LaunchPool[]): LaunchGroup {
  return {
    dex,
    label,
    pools: ps.length,
    medianLiquidityUsd: Math.round(median(ps.map((p) => p.liquidityUsd))),
    medianAgeMinutes: Math.round(median(ps.map((p) => p.ageMinutes))),
    thinPct: share(ps, (p) => p.thin),
    oneWayPct: share(ps, (p) => p.oneWay),
    dumpedPct: share(ps, (p) => p.dumped),
    deadPct: share(ps, (p) => p.dead),
    healthyPct: share(ps, (p) => p.healthy),
  };
}

const ago = (m: number) => (m < 90 ? `${Math.round(m)} minutes` : m < 48 * 60 ? `${Math.round(m / 60)} hours` : `${Math.round(m / 1440)} days`);

export function summarizeLaunches(network: string, pools: LaunchPool[], nowMs: number): LaunchHealth {
  const by = new Map<string, LaunchPool[]>();
  for (const p of pools) by.set(p.dex, [...(by.get(p.dex) ?? []), p]);
  const groups = [...by.entries()]
    .map(([dex, ps]) => group(dex, dexLabel(dex), ps))
    .sort((a, b) => b.pools - a.pools);
  const overall = group("all", "All new pools", pools);
  const windowMinutes = Math.round(Math.max(0, ...pools.map((p) => p.ageMinutes)));
  const worst = [...pools]
    .filter((p) => p.oneWay || p.dumped)
    .sort((a, b) => Number(b.oneWay) - Number(a.oneWay) || a.priceChangePct - b.priceChangePct)
    .slice(0, 10);
  const big = groups.filter((g) => g.pools >= 5);
  const worstDex = [...big].sort((a, b) => a.healthyPct - b.healthyPct)[0];
  const bestDex = [...big].sort((a, b) => b.healthyPct - a.healthyPct)[0];
  const chain = network === "solana" ? "Solana" : network.charAt(0).toUpperCase() + network.slice(1);
  let headline = pools.length
    ? `Of the last ${pools.length} new ${chain} pools (past ${ago(windowMinutes)}), only ${overall.healthyPct}% look tradable: ${overall.thinPct}% hold under $10k of liquidity and ${overall.oneWayPct}% show buys with zero sells.`
    : `No new ${chain} pools returned by CoinGecko right now.`;
  if (worstDex && bestDex && worstDex.dex !== bestDex.dex)
    headline += ` Healthiest venue: ${bestDex.label} (${bestDex.healthyPct}%). Weakest: ${worstDex.label} (${worstDex.healthyPct}%).`;
  return { network, sample: pools.length, windowMinutes, overall, groups, worst, headline, thresholds: LAUNCH_THRESHOLDS, generatedAt: nowMs };
}
