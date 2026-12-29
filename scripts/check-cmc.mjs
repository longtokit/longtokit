// Check a CoinMarketCap key against the endpoints LongToKit uses. Prints the shape of each answer, never the key.
// Usage: npm run check:cmc      (reads COINMARKETCAP_API_KEY from .env.local; costs about 10 credits)
import { readFileSync, existsSync } from "node:fs";
for (const f of [".env.local", ".env"]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/\s+#.*$/, "").replace(/^["']|["']$/g, "");
  }
}
const key = (process.env.COINMARKETCAP_API_KEY ?? "").trim();
if (!key) { console.error("Set COINMARKETCAP_API_KEY in .env.local first."); process.exit(1); }
const base = process.env.COINMARKETCAP_BASE_URL || "https://pro-api.coinmarketcap.com";
let bad = 0;
async function call(name, path, { query, body, show }) {
  try {
    const r = await fetch(`${base}${path}${query ? `?${new URLSearchParams(query)}` : ""}`, {
      method: body ? "POST" : "GET",
      headers: { accept: "application/json", "X-CMC_PRO_API_KEY": key, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000),
    });
    const j = await r.json().catch(() => ({}));
    const code = Number(j?.status?.error_code ?? 0);
    const ok = r.ok && !code;
    if (!ok) bad++;
    console.log(`${ok ? "OK  " : "FAIL"} ${name}: HTTP ${r.status}, credits ${j?.status?.credit_count ?? "?"}${ok ? "" : `, ${code} ${j?.status?.error_message ?? ""}`}`);
    if (ok) console.log("     " + JSON.stringify(show(j.data)));
    return ok ? j.data : null;
  } catch (e) {
    bad++;
    console.log(`FAIL ${name}: ${e.cause?.code ?? e.message}`);
    return null;
  }
}
const day = (t) => (t?.sts ?? []).find((s) => String(s.tp).toLowerCase() === "24h");
const tokenShape = (t) => ({ sym: t?.sym, p: t?.p, liqUsd: t?.liqUsd, hld: t?.hld, ts: t?.ts, pubAt: t?.pubAt, fpct: t?.fpct, windows: (t?.sts ?? []).map((s) => s.tp), day: day(t), pool0: t?.pls?.[0] && { addr: t.pls[0].addr, liqUsd: t.pls[0].liqUsd, v24: t.pls[0].v24, pubAt: t.pls[0].pubAt, bidx: t.pls[0].bidx } });
const secShape = (s) => { const x = Array.isArray(s) ? s[0] : s; return { evm: x?.evmDisplay, solana: x?.solanaDisplay, items: (x?.securityItems ?? []).map((i) => `${i.code}|${i.riskCode}=${i.isHit}`).slice(0, 25) }; };
const listShape = (d) => ({ count: d?.leaderboardList?.length, next: d?.nextPageIndex, hasNextPage: d?.hasNextPage, first: d?.leaderboardList?.[0] && { ...tokenShape(d.leaderboardList[0]), v24h: d.leaderboardList[0].v24h, ch24h: d.leaderboardList[0].ch24h, tsrc: d.leaderboardList[0].tsrc, pdex: d.leaderboardList[0].pdex } });
const trendShape = (d) => { const x = Array.isArray(d) ? d[0] : d; return { rows: Array.isArray(d) ? d.length : typeof d, ts: x?.ts, top10: x?.holdingRatioOfTop10, balance: x?.totalBalanceOfTop10 }; };

await call("key/info", "/v1/key/info", { show: (d) => ({ limit: d?.plan?.credit_limit_monthly, left: d?.usage?.current_month?.credits_left, perMinute: d?.plan?.rate_limit_minute }) });
const plats = await call("platform/list", "/v1/dex/platform/list", { show: (d) => (Array.isArray(d) ? d : []).filter((x) => /^(solana|base)$/i.test(x.n)).map((x) => ({ id: x.id, n: x.n })) });
const baseId = (Array.isArray(plats) ? plats : []).find((x) => /^base$/i.test(x.n))?.id;
if (plats && !baseId) { bad++; console.log("FAIL platform/list: no platform named Base"); }
for (const [name, platform, address] of [["Solana BONK", "solana", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"], ["Base AERO", "base", "0x940181a94a35a4569e4529a3cdfb74e38fd98631"]]) {
  await call(`token · ${name}`, "/v1/dex/token", { query: { platform, address }, show: tokenShape });
  await call(`security · ${name}`, "/v1/dex/security/detail", { query: { platformName: platform, address }, show: secShape });
  await call(`holders trend · ${name}`, "/v1/dex/holders/trend/list", { query: { platform, tokenAddress: address, interval: "1d", limit: "1" }, show: trendShape });
}
for (const [n, id] of [["Solana", "16"], ["Base", baseId && String(baseId)]]) {
  if (!id) continue;
  await call(`new tokens · ${n}`, "/v1/dex/new/list", { body: { platformIds: id, interval: "24h", pageSize: 50 }, show: listShape });
  await call(`trending · ${n}`, "/v1/dex/tokens/trending/list", { body: { platformIds: id, interval: "24h", pageSize: 50 }, show: listShape });
}
console.log(bad ? `\n${bad} check(s) failed.` : "\nAll endpoints answered.");
process.exit(bad ? 1 : 0);
