// CoinMarketCap DEX API client: 60 s cache, max 5 in flight, one retry on the per-minute limit.
import "server-only";
import { CMC_PLATFORM, parseCmcDiscovered, parseCmcLaunches, parseCmcSnapshot } from "../../core/coinmarketcap-parse";
import type { DiscoveredToken } from "../../core/coingecko-parse";
import type { TokenSnapshot } from "../../core/risk";
import { HttpError, LimitError } from "./http-error";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
const KEY = (process.env.COINMARKETCAP_API_KEY ?? "").replace(/\s+#.*$/, "").trim();
const BASE = (process.env.COINMARKETCAP_BASE_URL ?? "").trim() || "https://pro-api.coinmarketcap.com"; // override: tests only

const cache = new Map<string, { at: number; data: unknown }>();
const inflight = new Map<string, Promise<unknown>>();
let active = 0;
const queue: (() => void)[] = [];
const acquire = () => (active < 5 ? (active++, Promise.resolve()) : new Promise<void>((r) => queue.push(() => (active++, r()))));
const release = () => {
  active--;
  queue.shift()?.();
};
const fail = (status: number, message: string) => new HttpError(status, message, "coinmarketcap");

async function call<T = Json>(path: string, o: { query?: Record<string, string>; body?: Json; ttlMs?: number } = {}): Promise<T> {
  if (!KEY) throw fail(400, "COINMARKETCAP_API_KEY is not set on the server.");
  const url = `${BASE}${path}${o.query ? `?${new URLSearchParams(o.query)}` : ""}`;
  const id = url + (o.body ? JSON.stringify(o.body) : "");
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < (o.ttlMs ?? 60_000)) return hit.data as T;
  if (inflight.has(id)) return inflight.get(id) as Promise<T>;
  const p = (async () => {
    await acquire();
    try {
      for (let attempt = 0; ; attempt++) {
        const r = await fetch(url, {
          method: o.body ? "POST" : "GET",
          headers: { accept: "application/json", "X-CMC_PRO_API_KEY": KEY, ...(o.body ? { "content-type": "application/json" } : {}) },
          body: o.body ? JSON.stringify(o.body) : undefined,
          cache: "no-store",
          signal: AbortSignal.timeout(10_000),
        });
        const j: Json = await r.json().catch(() => ({}));
        const code = Number(j?.status?.error_code ?? 0); // a string on some versions
        const text = String(j?.status?.error_message ?? "").slice(0, 200);
        if (r.status === 429 || (code >= 1008 && code <= 1011)) {
          // 1009 = daily, 1010 = monthly allowance used up; 1008 / 1011 = per minute
          if (code === 1009 || code === 1010) throw new LimitError("coinmarketcap", "quota", `CoinMarketCap credits used up (${code}). ${text}`);
          if (attempt < 1) {
            await new Promise((ok) => setTimeout(ok, 2000));
            continue;
          }
          throw new LimitError("coinmarketcap", "rate", `CoinMarketCap rate limit (${code || 429}). ${text}`);
        }
        if (r.status === 401) throw fail(401, `CoinMarketCap rejected the API key. Check COINMARKETCAP_API_KEY. ${text}`);
        // key/info still answers (and shows full credits) when the plan has expired, every data call gets this
        if (code === 1003 || code === 1004) throw fail(402, `CoinMarketCap plan is not active (${code}). ${text} Renew it at pro.coinmarketcap.com/account/plan.`);
        if (r.status === 402 || r.status === 403) throw fail(r.status, `CoinMarketCap plan does not allow ${path} (${code || r.status}). ${text}`);
        if (!r.ok || code) throw fail(r.ok ? 502 : r.status, `CoinMarketCap ${path}: ${code || r.status} ${text}`);
        cache.set(id, { at: Date.now(), data: j.data });
        return j.data;
      }
    } finally {
      release();
      inflight.delete(id);
    }
  })();
  inflight.set(id, p);
  return p as Promise<T>;
}

const platform = (network: string) => {
  const p = CMC_PLATFORM[network];
  if (!p) throw fail(400, `CoinMarketCap: network ${network} is not supported.`);
  return p;
};

/** 3 calls: token detail (required), security and holder trend (best effort; the trend needs the Builder plan or higher). */
export async function cmcSnapshot(network: string, address: string): Promise<TokenSnapshot> {
  const p = platform(network);
  const [t, sec, trend] = await Promise.all([
    call("/v1/dex/token", { query: { platform: p, address } }),
    call("/v1/dex/security/detail", { query: { platformName: p, address }, ttlMs: 10 * 60_000 }).catch(() => null),
    call("/v1/dex/holders/trend/list", { query: { platform: p, tokenAddress: address, interval: "1d", limit: "1" }, ttlMs: 10 * 60_000 }).catch(() => null),
  ]);
  if (!t?.addr && !t?.sym) throw fail(404, "CoinMarketCap has no DEX data for this token (404). Check the network id and address.");
  const s = parseCmcSnapshot(network, address, t, sec, trend, Math.floor(Date.now() / 1000));
  if (!s.topPoolAddress && !s.liquidityUsd) throw fail(404, `No DEX pool found for ${s.symbol} on ${network}.`);
  return s;
}

/** Numeric platform id for the list endpoints. Solana is 16 (documented); the others are looked up once a day. */
async function platformId(network: string): Promise<string> {
  if (network === "solana") return "16";
  const name = platform(network);
  const all = await call<Json[]>("/v1/dex/platform/list", { ttlMs: 24 * 3600_000 });
  const hit = (Array.isArray(all) ? all : []).find((x) => String(x?.n ?? "").toLowerCase() === name);
  if (!hit?.id) throw fail(502, `CoinMarketCap does not list the platform "${name}".`);
  return String(hit.id);
}

async function pages(kind: "new" | "trending", network: string, want: number, ttlMs: number): Promise<Json[]> {
  const path = kind === "new" ? "/v1/dex/new/list" : "/v1/dex/tokens/trending/list";
  const platformIds = await platformId(network);
  const out: Json[] = [];
  let got = 0;
  let next: string | undefined;
  for (let i = 0; i < 6 && got < want; i++) {
    let d: Json;
    try {
      d = await call(path, { body: { platformIds, interval: "24h", pageSize: 50, ...(next ? { nextPageIndex: next } : {}) }, ttlMs });
    } catch (e) {
      if (!out.length) throw e;
      break; // keep the pages we have
    }
    const n = d?.leaderboardList?.length ?? 0;
    if (!n) break;
    out.push(d);
    got += n;
    const cursor = d.nextPageIndex == null ? "" : String(d.nextPageIndex);
    if (!cursor || cursor === next || d.hasNextPage === false) break;
    next = cursor;
  }
  return out;
}

export async function cmcDiscover(network: string, kind: "new" | "trending", want: number, ttlMs = 120_000): Promise<DiscoveredToken[]> {
  const now = Math.floor(Date.now() / 1000);
  const seen = new Set<string>();
  return (await pages(kind, network, want, ttlMs)).flatMap((d) => parseCmcDiscovered(network, d, now)).filter((x) => !seen.has(x.address) && seen.add(x.address));
}

export async function cmcLaunches(network: string, want: number, nowMs: number) {
  const ps = await pages("new", network, want, 300_000);
  return { pools: parseCmcLaunches(network, ps, nowMs), pages: ps.length };
}

/** Plan usage, after one real data call (cached 10 minutes): key/info alone also answers for an expired plan. */
export async function cmcUsage(): Promise<{ limit: number | null; used: number | null; left: number | null; resetAt: string | null }> {
  await call("/v1/dex/platform/list", { ttlMs: 10 * 60_000 });
  const d = await call("/v1/key/info", { ttlMs: 60_000 });
  const n = (v: unknown) => (v === undefined || v === null || !Number.isFinite(Number(v)) ? null : Number(v));
  return {
    limit: n(d?.plan?.credit_limit_monthly),
    used: n(d?.usage?.current_month?.credits_used),
    left: n(d?.usage?.current_month?.credits_left),
    resetAt: d?.plan?.credit_limit_monthly_reset_timestamp ?? null,
  };
}
