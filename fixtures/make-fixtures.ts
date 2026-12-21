/**
 * Generates SYNTHETIC sample responses shaped like the CoinGecko onchain API, used for
 * offline demo mode + tests. These are NOT real tokens. Run: npx tsx fixtures/make-fixtures.ts
 */
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const NOW = Date.parse("2026-12-14T09:00:00Z");
const hoursAgo = (h: number) => new Date(NOW - h * 3600_000).toISOString();
const WETH = "0x4200000000000000000000000000000000000006";
const ETH_USD = 3000;

interface Spec {
  key: string;
  address: string;
  symbol: string;
  name: string;
  priceUsd: number;
  priceNative: number;
  liq: number;
  vol: number;
  chg24: number;
  poolAgeH: number;
  buys: number;
  sells: number;
  holders: number;
  top10: number;
  gt: number;
  honeypot: "yes" | "no" | "unknown";
  mint: "yes" | "no";
}

const specs: Spec[] = [
  { key: "goodcat", address: "0x00000000000000000000000000000000000a11ce", symbol: "GOODCAT", name: "Good Cat (sample)",
    priceUsd: 0.0421, priceNative: 0.0421 / ETH_USD, liq: 1_250_000, vol: 640_000, chg24: 6.2, poolAgeH: 24 * 210,
    buys: 1830, sells: 1712, holders: 18_400, top10: 22.4, gt: 82.5, honeypot: "no", mint: "no" },
  { key: "trapdog", address: "0x000000000000000000000000000000000000beef", symbol: "TRAPDOG", name: "Trap Dog (sample)",
    priceUsd: 0.00091, priceNative: 0.00091 / ETH_USD, liq: 88_000, vol: 310_000, chg24: 340, poolAgeH: 9,
    buys: 412, sells: 0, holders: 96, top10: 91.3, gt: 18.0, honeypot: "yes", mint: "yes" },
  { key: "pumpai", address: "0x0000000000000000000000000000000000000bad", symbol: "PUMPAI", name: "Pump AI (sample)",
    // USD quote says $0.25 but the pool implies 0.18 (≈ -28%): stale/manipulated aggregate
    priceUsd: 0.25, priceNative: 0.18 / ETH_USD, liq: 420_000, vol: 380_000, chg24: -12, poolAgeH: 24 * 40,
    buys: 520, sells: 610, holders: 3_900, top10: 41.0, gt: 61.0, honeypot: "unknown", mint: "no" },
];

const out: Record<string, unknown> = { _note: "SYNTHETIC sample data shaped like CoinGecko onchain API responses. Not real tokens.", ethUsdFallback: ETH_USD };

for (const s of specs) {
  const poolAddr = "0x" + s.key.padEnd(8, "0").replace(/[^0-9a-f]/g, "c").slice(0, 8) + "0".repeat(32);
  const token = {
    data: {
      id: `base_${s.address}`, type: "token",
      attributes: { address: s.address, name: s.name, symbol: s.symbol, decimals: 18, price_usd: String(s.priceUsd),
        fdv_usd: String(s.priceUsd * 1e9), total_reserve_in_usd: String(s.liq), volume_usd: { h24: String(s.vol) }, market_cap_usd: null },
    },
    included: [
      { id: `base_${poolAddr}`, type: "pool",
        attributes: { address: poolAddr, name: `${s.symbol} / WETH`, pool_created_at: hoursAgo(s.poolAgeH),
          base_token_price_usd: String(s.priceUsd), base_token_price_native_currency: String(s.priceNative),
          quote_token_price_native_currency: "1.0", reserve_in_usd: String(s.liq),
          price_change_percentage: { h1: "0.4", h24: String(s.chg24) },
          transactions: { h24: { buys: s.buys, sells: s.sells, buyers: Math.round(s.buys * 0.6), sellers: Math.round(s.sells * 0.6) } },
          volume_usd: { h24: String(s.vol) } },
        relationships: { base_token: { data: { id: `base_${s.address}`, type: "token" } }, quote_token: { data: { id: `base_${WETH}`, type: "token" } } } },
    ],
  };
  const info = {
    data: { id: `base_${s.address}`, type: "token",
      attributes: { address: s.address, name: s.name, symbol: s.symbol, gt_score: s.gt,
        holders: { count: s.holders, distribution_percentage: { top_10: String(s.top10), "11_20": "8.1", "21_40": "6.3", rest: String(100 - s.top10 - 14.4) } },
        mint_authority: s.mint, freeze_authority: "no", is_honeypot: s.honeypot } },
  };
  // 40 trades for airdrop eligibility (#8)
  const trades = {
    data: Array.from({ length: 40 }, (_, i) => ({
      type: "trade",
      attributes: { kind: i % 4 === 3 ? "sell" : "buy", volume_in_usd: String(((i * 37) % 900) + 5),
        tx_from_address: "0x" + createHash("sha256").update(`${s.key}-wallet-${i % 30}`).digest("hex").slice(0, 40),
        block_timestamp: hoursAgo(i / 4) },
    })),
  };
  out[s.address] = { token, info, trades, pool: poolAddr };
}

writeFileSync(join(here, "sample-data.json"), JSON.stringify(out, null, 2));
console.log("wrote fixtures/sample-data.json");
