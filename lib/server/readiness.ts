// Readiness of every Solana Mainnet feature, for /setup → "Solana Mainnet".
// Reports only booleans, public addresses, latencies and the NAMES of missing env vars: never a secret value.
import "server-only";
import { cg } from "./data";
import { HAS_CG, HAS_CMC, sourceStatus } from "./data-source";
import { cmcUsage } from "./coinmarketcap";
import { tokenUrl } from "@/core/coingecko-parse";
import { SOLANA_RPC, SOLANA_RPC_LABEL } from "./solana";
import { JUP_BASE, JUP_KEYED, jupHeaders } from "./second-opinion";
import { STORE_KIND, get, set } from "./store";
import { TELEGRAM_ON, botUsername, webhookInfo } from "./telegram";
import { lastCronRuns } from "./cron";
import { MAINNET_FACILITATOR_CONFIGURED, probeMainnetFacilitator, tierInfo, SOLANA_MAINNET } from "./x402";

export type CheckStatus = "ok" | "warn" | "missing" | "error";
export type Check = { id: string; label: string; status: CheckStatus; detail: string; env?: string[]; fix?: string; ms?: number };
export type Feature = { id: string; label: string; needs: string[]; optional?: string[]; status: CheckStatus };
export type Readiness = { checkedAt: number; host: "vercel" | "local" | "server"; checks: Check[]; features: Feature[]; score: { ready: number; total: number } };

const clean = (v?: string) => (v ?? "").replace(/\s+#.*$/, "").trim();
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const RUGCHECK = clean(process.env.RUGCHECK_API_URL) || "https://api.rugcheck.xyz/v1";
const ON_VERCEL = !!process.env.VERCEL;
const PROD = process.env.NODE_ENV === "production";

async function timed<T>(fn: () => Promise<T>): Promise<{ v?: T; e?: string; ms: number }> {
  const t = Date.now();
  try {
    return { v: await fn(), ms: Date.now() - t };
  } catch (e) {
    return { e: (e as Error).message.slice(0, 220), ms: Date.now() - t };
  }
}
async function fetchJson(url: string, init: RequestInit = {}, ms = 6000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`HTTP ${r.status}${j?.message ? `: ${String(j.message).slice(0, 120)}` : j?.error ? `: ${String(j.error).slice(0, 120)}` : ""}`);
    return j;
  } finally {
    clearTimeout(timer);
  }
}
const rpc = (method: string, params: unknown[]) =>
  fetchJson(SOLANA_RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((j) => {
    if (j.error) throw new Error(j.error.message ?? JSON.stringify(j.error));
    return j.result;
  });
const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60_000);
  return m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

async function run(): Promise<Readiness> {
  const checks: Check[] = [];
  const add = (c: Check) => checks.push(c);

  // ---- data -------------------------------------------------------------------------------------------
  const [src, cmc, cgr, slot, mint, holders, rc, jup, storeP, tg, cron, fac] = await Promise.all([
    timed(() => sourceStatus()),
    HAS_CMC ? timed(() => cmcUsage()) : Promise.resolve(null),
    HAS_CG ? timed(() => cg(tokenUrl("demo", "solana", USDC), 10 * 60_000)) : Promise.resolve(null),
    timed(() => rpc("getSlot", [{ commitment: "confirmed" }])),
    timed(() => rpc("getAccountInfo", [USDC, { encoding: "jsonParsed", commitment: "confirmed" }])),
    timed(() => rpc("getTokenLargestAccounts", [BONK, { commitment: "confirmed" }])),
    timed(() => fetchJson(`${RUGCHECK}/tokens/${BONK}/report/summary`)),
    timed(() => fetchJson(`${JUP_BASE}/tokens/v2/search?query=${USDC}`, { headers: { accept: "application/json", ...jupHeaders() } })),
    timed(async () => {
      await set("meta:readiness:ping", Date.now(), 600);
      return get<number>("meta:readiness:ping");
    }),
    TELEGRAM_ON ? timed(async () => ({ user: await botUsername(), hook: await webhookInfo() })) : Promise.resolve(null),
    timed(() => lastCronRuns()),
    MAINNET_FACILITATOR_CONFIGURED() ? timed(() => probeMainnetFacilitator()) : Promise.resolve(null),
  ]);

  // CoinMarketCap can stand in for CoinGecko, so a CoinGecko problem is then a warning, not an outage
  const covered = !!cmc && !cmc.e && src.v?.mode !== "coingecko";
  add(
    !HAS_CG && covered
      ? { id: "coingecko", label: "CoinGecko API key", status: "warn", detail: "Not set: CoinMarketCap answers instead.", env: ["COINGECKO_API_KEY", "COINGECKO_PLAN"] }
      : !HAS_CG
      ? { id: "coingecko", label: "CoinGecko API key", status: "missing", detail: "Only the 3 sample tokens work: no live Solana prices, pools or Rug Radar.", env: ["COINGECKO_API_KEY", "COINGECKO_PLAN"], fix: "Get a key at coingecko.com/en/api (Demo works; Pro for higher limits) and set COINGECKO_API_KEY (+ COINGECKO_PLAN=pro for a Pro key)." }
      : cgr?.e
        ? { id: "coingecko", label: "CoinGecko API key", status: covered ? "warn" : "error", detail: covered ? `${cgr.e} CoinMarketCap answers instead.` : cgr.e, env: ["COINGECKO_API_KEY", "COINGECKO_PLAN"], fix: "Check the key and COINGECKO_PLAN (demo keys start with CG- and use the public host).", ms: cgr.ms }
        : { id: "coingecko", label: "CoinGecko API key", status: "ok", detail: "Solana onchain data reachable (USDC token lookup).", ms: cgr?.ms },
  );

  add(
    !HAS_CMC
      ? { id: "coinmarketcap", label: "CoinMarketCap API key (backup)", status: "missing", detail: "Optional. Takes over when CoinGecko runs out of calls. Choose the source at /admin.", env: ["COINMARKETCAP_API_KEY", "ADMIN_WALLETS"], fix: "Get a key at pro.coinmarketcap.com (new and trending token lists need the Startup plan or higher)." }
      : cmc?.e
        ? { id: "coinmarketcap", label: "CoinMarketCap API key (backup)", status: "error", detail: cmc.e, env: ["COINMARKETCAP_API_KEY"], fix: "Run npm run check:cmc to test the key.", ms: cmc.ms }
        : { id: "coinmarketcap", label: "CoinMarketCap API key (backup)", status: "ok", detail: `Key accepted. In use now: ${src.v?.active === "coinmarketcap" ? "CoinMarketCap" : "CoinGecko"}.`, ms: cmc?.ms },
  );

  const publicRpc = SOLANA_RPC.includes("api.mainnet-beta.solana.com");
  add(
    slot.e || mint.e
      ? { id: "rpc", label: `Solana RPC (${SOLANA_RPC_LABEL})`, status: "error", detail: slot.e ?? mint.e ?? "", env: ["SOLANA_RPC_URL", "HELIUS_API_KEY"], fix: "Set HELIUS_API_KEY (free at helius.dev) or SOLANA_RPC_URL to a mainnet RPC you control.", ms: slot.ms }
      : publicRpc
        ? { id: "rpc", label: `Solana RPC (${SOLANA_RPC_LABEL})`, status: "warn", detail: `Mainnet slot ${slot.v}. The public RPC is shared and rate limited per IP; serverless hosts hit its limits quickly.`, env: ["HELIUS_API_KEY", "SOLANA_RPC_URL"], fix: "Set HELIUS_API_KEY (free plan) or SOLANA_RPC_URL for reliable mint/freeze-authority checks.", ms: slot.ms }
        : { id: "rpc", label: `Solana RPC (${SOLANA_RPC_LABEL})`, status: "ok", detail: `Mainnet slot ${slot.v}; mint accounts readable (Token-2022 aware).`, ms: slot.ms },
  );
  add(
    holders.e
      ? { id: "holders", label: "Top-10 holder share (RPC)", status: "warn", detail: `getTokenLargestAccounts failed: ${holders.e}. Falls back to CoinGecko holder data when present.`, env: ["HELIUS_API_KEY", "SOLANA_RPC_URL"], fix: "Use a dedicated RPC (Helius etc.): public RPC often throttles this heavy call.", ms: holders.ms }
      : { id: "holders", label: "Top-10 holder share (RPC)", status: "ok", detail: "getTokenLargestAccounts works.", ms: holders.ms },
  );
  add(
    rc.e
      ? { id: "rugcheck", label: "RugCheck second opinion", status: "warn", detail: `Unreachable: ${rc.e}. Checks still work without it.`, env: ["RUGCHECK_API_URL"], ms: rc.ms }
      : { id: "rugcheck", label: "RugCheck second opinion", status: "ok", detail: "Public API, no key needed.", ms: rc.ms },
  );
  add(
    jup.e
      ? { id: "jupiter", label: "Jupiter (tokens + safe swap quote)", status: JUP_KEYED ? "error" : "warn", detail: `${jup.e}${JUP_KEYED ? "" : " (keyless access is heavily rate limited)"}`, env: ["JUPITER_API_KEY"], fix: "Create a free key at portal.jup.ag and set JUPITER_API_KEY.", ms: jup.ms }
      : JUP_KEYED
        ? { id: "jupiter", label: "Jupiter (tokens + safe swap quote)", status: "ok", detail: "api.jup.ag with your API key.", ms: jup.ms }
        : { id: "jupiter", label: "Jupiter (tokens + safe swap quote)", status: "warn", detail: "Works keyless, but at a very low rate limit: quotes will fail under load.", env: ["JUPITER_API_KEY"], fix: "Create a free key at portal.jup.ag and set JUPITER_API_KEY.", ms: jup.ms },
  );

  // ---- accounts ---------------------------------------------------------------------------------------
  add(
    storeP.e
      ? { id: "store", label: `Storage (${STORE_KIND === "kv" ? "Upstash Redis" : "local file"})`, status: "error", detail: storeP.e, env: ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"], fix: "Check the Upstash REST URL/token (docs/v1-sol/06).", ms: storeP.ms }
      : STORE_KIND === "file"
        ? { id: "store", label: "Storage (local file)", status: ON_VERCEL ? "error" : "warn", detail: ON_VERCEL ? "Serverless file storage is NOT persistent: watchlists, Telegram links and stats get lost." : "Fine on your own machine; production needs Redis.", env: ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"], fix: "Create a free Upstash Redis database and set its REST URL + token (docs/v1-sol/06).", ms: storeP.ms }
        : { id: "store", label: "Storage (Upstash Redis)", status: "ok", detail: "Read/write OK.", ms: storeP.ms },
  );
  const sess = clean(process.env.SESSION_SECRET);
  add(
    sess.length >= 32
      ? { id: "session", label: "Phantom sign-in session secret", status: "ok", detail: "SESSION_SECRET set (≥ 32 chars)." }
      : { id: "session", label: "Phantom sign-in session secret", status: PROD ? "missing" : "warn", detail: PROD ? "Without it a random secret is kept in storage; set a fixed one in production." : "Dev fallback: random secret kept in storage.", env: ["SESSION_SECRET"], fix: "npm run deploy:env generates one (or: openssl rand -hex 32)." },
  );
  const site = clean(process.env.NEXT_PUBLIC_SITE_URL);
  add(
    site
      ? { id: "site", label: "Public site URL", status: "ok", detail: site }
      : { id: "site", label: "Public site URL", status: "warn", detail: "Links in Telegram alerts and the agent card fall back to the request host.", env: ["NEXT_PUBLIC_SITE_URL"], fix: "Set NEXT_PUBLIC_SITE_URL=https://your-domain (Sign-In With Solana always uses the page's own host)." },
  );

  // ---- alerts + cron ----------------------------------------------------------------------------------
  if (!tg) add({ id: "telegram", label: "Telegram bot", status: "missing", detail: "Watchlist alerts cannot be delivered.", env: ["TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET"], fix: "Create a bot with @BotFather, set TELEGRAM_BOT_TOKEN, then npm run telegram:webhook." });
  else if (tg.e) add({ id: "telegram", label: "Telegram bot", status: "error", detail: tg.e, env: ["TELEGRAM_BOT_TOKEN"], fix: "The token is wrong or revoked: copy it again from @BotFather.", ms: tg.ms });
  else {
    const hook = tg.v!.hook;
    const hookOk = hook.url.endsWith("/api/telegram/webhook");
    const hookSecret = !!clean(process.env.TELEGRAM_WEBHOOK_SECRET);
    add({
      id: "telegram",
      label: "Telegram bot",
      status: hookOk && !hook.last_error_message && (hookSecret || !PROD) ? "ok" : "warn",
      detail: `@${tg.v!.user} · webhook ${hookOk ? `→ ${hook.url.replace(/^https?:\/\//, "").split("/")[0]}` : "not set (bot only answers via polling in dev)"}${hook.last_error_message ? ` · last error: ${hook.last_error_message}` : ""}${hookSecret ? "" : " · no TELEGRAM_WEBHOOK_SECRET"}`,
      env: hookOk && hookSecret ? undefined : ["TELEGRAM_WEBHOOK_SECRET", "NEXT_PUBLIC_SITE_URL"],
      fix: hookOk && !hook.last_error_message && hookSecret ? undefined : "After deploying: npm run telegram:webhook (registers https://your-domain/api/telegram/webhook with the secret).",
      ms: tg.ms,
    });
  }
  const cronSecret = !!clean(process.env.CRON_SECRET);
  const runs = cron.v ?? { daily: null, outcomes: null };
  const hourlyOk = runs.outcomes !== null && Date.now() - runs.outcomes < 3 * 3600_000;
  const dailyOk = runs.daily !== null && Date.now() - runs.daily < 30 * 3600_000;
  add({
    id: "cron",
    label: "Cron jobs (alerts + accuracy tracker)",
    status: !cronSecret ? "missing" : dailyOk && hourlyOk ? "ok" : "warn",
    detail: !cronSecret
      ? "CRON_SECRET not set: /api/cron/* answer 503, so no alerts and no accuracy tracking."
      : `Daily job: ${runs.daily ? ago(runs.daily) : "never ran"} · hourly tracker: ${runs.outcomes ? ago(runs.outcomes) : "never ran"}.`,
    env: cronSecret ? undefined : ["CRON_SECRET"],
    fix: !cronSecret
      ? "npm run deploy:env generates CRON_SECRET; vercel.json already schedules /api/cron/daily."
      : hourlyOk
        ? undefined
        : "Add an hourly job (cron-job.org, GitHub Actions…) calling GET /api/cron/outcomes with Authorization: Bearer $CRON_SECRET (npm run cron -- outcomes to test).",
  });

  // ---- payments ---------------------------------------------------------------------------------------
  const sol = tierInfo("solana-mainnet");
  if (sol.status !== "live")
    add({ id: "x402", label: "Paid API · Solana Mainnet (x402)", status: "missing", detail: `Endpoints /api/mainnet/solana/... answer 503 until configured.`, env: sol.missing.map((m) => m.split(" ")[0]), fix: "Set the receiving wallet + CDP API key (docs/agent-api/04)." });
  else if (fac?.e || (fac?.v && !fac.v.ok))
    add({ id: "x402", label: "Paid API · Solana Mainnet (x402)", status: "error", detail: `Facilitator: ${fac?.e ?? fac?.v?.error}`, env: ["CDP_API_KEY_ID", "CDP_API_KEY_SECRET"], fix: "Check the CDP API key (portal.cdp.coinbase.com) or X402_MAINNET_FACILITATOR.", ms: fac?.ms });
  else if (fac?.v && !fac.v.networks.includes(SOLANA_MAINNET))
    add({ id: "x402", label: "Paid API · Solana Mainnet (x402)", status: "error", detail: `The facilitator does not settle Solana mainnet (supports: ${fac.v.networks.join(", ") || "none"}).`, env: ["X402_MAINNET_FACILITATOR"], ms: fac.ms });
  else add({ id: "x402", label: "Paid API · Solana Mainnet (x402)", status: "ok", detail: `USDC to ${sol.options[0]?.payTo} · facilitator ${sol.facilitator === "cdp" ? "Coinbase CDP" : "custom"} supports Solana mainnet.`, ms: fac?.ms });

  // ---- hygiene: wallet keys must not live on the server -----------------------------------------------
  const keys = ["AGENT_PRIVATE_KEY", "SOLANA_AGENT_PRIVATE_KEY", "EVM_AGENT_PRIVATE_KEY", "CHAINLINK_AGENT_PRIVATE_KEY"].filter((k) => clean(process.env[k]));
  add(
    keys.length && (ON_VERCEL || PROD)
      ? { id: "keys", label: "No wallet keys on the server", status: "warn", detail: `Set on this deployment: ${keys.join(", ")}. The web app never needs them.`, env: keys, fix: "Remove them from Vercel → Settings → Environment Variables (keep them only in your local .env)." }
      : { id: "keys", label: "No wallet keys on the server", status: "ok", detail: ON_VERCEL || PROD ? "No agent/wallet private keys found." : "Local dev: agent keys in .env are fine (never push them)." },
  );

  const by = Object.fromEntries(checks.map((c) => [c.id, c.status])) as Record<string, CheckStatus>;
  const worst = (ids: string[]): CheckStatus => (ids.some((i) => by[i] === "missing" || by[i] === "error") ? (ids.some((i) => by[i] === "error") ? "error" : "missing") : ids.some((i) => by[i] === "warn") ? "warn" : "ok");
  const feature = (id: string, label: string, needs: string[], optional: string[] = []): Feature => {
    const s = worst(needs);
    const o = worst(optional);
    return { id, label, needs, optional, status: s !== "ok" ? s : o === "ok" ? "ok" : "warn" };
  };
  const features: Feature[] = [
    feature("check", "Check a Solana token (verdict, mint/freeze authority, Token-2022)", ["coingecko", "rpc"], ["holders", "rugcheck", "jupiter"]),
    feature("radar", "Rug Radar · Solana", ["coingecko"], ["rpc"]),
    feature("quote", "Safe swap quote (Jupiter, unsigned tx)", ["coingecko", "rpc", "jupiter"]),
    feature("login", "Phantom sign-in + server watchlist", ["store", "session"], ["site"]),
    feature("alerts", "Telegram alerts for the watchlist", ["store", "session", "telegram", "cron"], ["site"]),
    feature("stats", "Public /stats + accuracy tracker", ["store", "cron", "coingecko"]),
    feature("paid", "Paid API in real USDC on Solana (x402)", ["x402", "coingecko", "rpc"]),
  ];
  return { checkedAt: Date.now(), host: ON_VERCEL ? "vercel" : PROD ? "server" : "local", checks, features, score: { ready: features.filter((f) => f.status === "ok").length, total: features.length } };
}

let cache: { at: number; p: Promise<Readiness> } | null = null;
/** Probes hit outside services, so results are shared for 60 s (fresh=true only from localhost). */
export function solanaReadiness(fresh = false): Promise<Readiness> {
  if (!fresh && cache && Date.now() - cache.at < 60_000) return cache.p;
  const p = run();
  cache = { at: Date.now(), p };
  p.catch(() => (cache = null));
  return p;
}
