/**
 * LongToKit — CRE workflow "longto-oracle" (Ideas #1, #3, #6 data path)
 *
 *  cron ─▶ every DON node fetches CoinGecko onchain data for each long-tail token (HTTP capability)
 *       ─▶ per-field MEDIAN consensus across nodes (no single node / API response can move the price)
 *       ─▶ deterministic risk score computed in DON mode (core/risk.ts)
 *       ─▶ signed report ─▶ Chainlink Forwarder ─▶ LongToOracle.onReport() on Ethereum Sepolia
 *
 * The onchain RugGuard (#3) and HybridSanityChecker (#6) contracts read what this workflow writes.
 *
 * Handler logic lives here so it can be unit-tested; main.ts is the WASM entrypoint.
 */
import {
  bytesToHex,
  ConsensusAggregationByFields,
  cre,
  getNetwork,
  type HTTPSendRequester,
  median,
  ok,
  prepareReportRequest,
  type Runtime,
  text,
} from "@chainlink/cre-sdk";
import { z } from "zod";
import { CG_HEADER, parseSnapshot, tokenInfoUrl, tokenUrl } from "../../core/coingecko-parse";
import { scoreRisk, type TokenSnapshot } from "../../core/risk";
import { encodeReport, toOnchainUpdate } from "../../core/report";

export const configSchema = z.object({
  schedule: z.string(),
  coingeckoPlan: z.enum(["demo", "pro"]),
  chainSelectorName: z.string(),
  oracleAddress: z.string(),
  gasLimit: z.string(),
  tokens: z.array(z.object({ network: z.string(), address: z.string() })).min(1),
});
export type Config = z.infer<typeof configSchema>;

/** Numeric-only observation so every field can be median-aggregated across nodes. */
type Observation = {
  priceUsd: number;
  priceNative: number;
  liquidityUsd: number;
  volume24hUsd: number;
  priceChange24hPct: number;
  poolAgeHours: number;
  buys24h: number;
  sells24h: number;
  holderCount: number; // -1 = unknown
  top10HolderPct: number; // -1 = unknown
  gtScore: number; // -1 = unknown
  honeypot: number; // 0 no, 1 yes, 2 unknown
  mintAuthority: number; // 0 no, 1 yes, 2 unknown
  observedAt: number;
};

const tri = (v: "yes" | "no" | "unknown") => (v === "no" ? 0 : v === "yes" ? 1 : 2);
const untri = (n: number): "yes" | "no" | "unknown" => (n === 0 ? "no" : n === 1 ? "yes" : "unknown");

/** Runs on each node individually (node mode). */
const observeToken = (
  sendRequester: HTTPSendRequester,
  plan: "demo" | "pro",
  apiKey: string,
  network: string,
  address: string,
  nowSec: number,
): Observation => {
  const headers = { accept: "application/json", [CG_HEADER[plan]]: apiKey };
  const get = (url: string) => {
    const res = sendRequester.sendRequest({ url, method: "GET", headers }).result();
    if (!ok(res)) throw new Error(`CoinGecko ${res.statusCode} for ${url}`);
    return JSON.parse(text(res));
  };
  const token = get(tokenUrl(plan, network, address));
  let info: unknown = null; // token info (GT score, holders, honeypot) is best-effort: unknowns are scored as such
  try {
    info = get(tokenInfoUrl(plan, network, address));
  } catch {
    info = null;
  }
  const s = parseSnapshot(network, address, token, info, nowSec);
  return {
    priceUsd: s.priceUsd,
    priceNative: s.priceNative,
    liquidityUsd: s.liquidityUsd,
    volume24hUsd: s.volume24hUsd,
    priceChange24hPct: s.priceChange24hPct,
    poolAgeHours: s.poolAgeHours,
    buys24h: s.buys24h,
    sells24h: s.sells24h,
    holderCount: s.holderCount ?? -1,
    top10HolderPct: s.top10HolderPct ?? -1,
    gtScore: s.gtScore ?? -1,
    honeypot: tri(s.isHoneypot),
    mintAuthority: tri(s.mintAuthority),
    observedAt: nowSec,
  };
};

const medianAll = ConsensusAggregationByFields<Observation>({
  priceUsd: median,
  priceNative: median,
  liquidityUsd: median,
  volume24hUsd: median,
  priceChange24hPct: median,
  poolAgeHours: median,
  buys24h: median,
  sells24h: median,
  holderCount: median,
  top10HolderPct: median,
  gtScore: median,
  honeypot: median,
  mintAuthority: median,
  observedAt: median,
});

export const onCron = (runtime: Runtime<Config>): string => {
  const cfg = runtime.config;
  const apiKey = runtime.getSecret({ id: "COINGECKO_API_KEY" }).result().value;
  const nowSec = Math.floor(runtime.now().getTime() / 1000);
  const http = new cre.capabilities.HTTPClient();

  const updates = cfg.tokens.map(({ network, address }) => {
    const o = http.sendRequest(runtime, observeToken, medianAll)(cfg.coingeckoPlan, apiKey, network, address, nowSec).result();
    const snap: TokenSnapshot = {
      network,
      address: address.toLowerCase(),
      symbol: "",
      priceUsd: o.priceUsd,
      priceNative: o.priceNative,
      liquidityUsd: o.liquidityUsd,
      volume24hUsd: o.volume24hUsd,
      priceChange24hPct: o.priceChange24hPct,
      poolAgeHours: o.poolAgeHours,
      buys24h: o.buys24h,
      sells24h: o.sells24h,
      holderCount: o.holderCount < 0 ? null : o.holderCount,
      top10HolderPct: o.top10HolderPct < 0 ? null : o.top10HolderPct,
      gtScore: o.gtScore < 0 ? null : o.gtScore,
      isHoneypot: untri(Math.round(o.honeypot)),
      mintAuthority: untri(Math.round(o.mintAuthority)),
      topPoolAddress: "",
      observedAt: Math.floor(o.observedAt),
    };
    const risk = scoreRisk(snap); // deterministic -> identical on every node
    runtime.log(`${network}:${address} price=$${snap.priceUsd} liq=$${Math.round(snap.liquidityUsd)} risk=${risk.score} [${risk.flagNames.join(",")}] ${risk.verdict}`);
    return toOnchainUpdate(snap, risk);
  });

  const network = getNetwork({ chainFamily: "evm", chainSelectorName: cfg.chainSelectorName, isTestnet: true });
  if (!network) throw new Error(`Unknown chain ${cfg.chainSelectorName}`);
  const evm = new cre.capabilities.EVMClient(network.chainSelector.selector);

  const report = runtime.report(prepareReportRequest(encodeReport(updates))).result();
  const resp = evm
    .writeReport(runtime, { receiver: cfg.oracleAddress, report, gasConfig: { gasLimit: cfg.gasLimit } })
    .result();
  runtime.log(`writeReport status=${resp.txStatus} tx=${resp.txHash ? bytesToHex(resp.txHash) : "-"}`);
  return `updated ${updates.length} tokens`;
};

export const initWorkflow = (config: Config) => {
  const cron = new cre.capabilities.CronCapability();
  return [cre.handler(cron.trigger({ schedule: config.schedule }), onCron)];
};
