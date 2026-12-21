// Solana mint facts straight from the chain (mint/freeze authority, Token-2022 extensions, top holders).
// RPC: SOLANA_RPC_URL, else Helius when HELIUS_API_KEY is set, else the public mainnet endpoint (rate-limited).
import "server-only";
import { parseMintAccount, top10SharePct, type SolanaMintFacts } from "@/core/solana-mint";

const clean = (v?: string) => (v ?? "").replace(/\s+#.*$/, "").trim();
export const SOLANA_RPC =
  clean(process.env.SOLANA_RPC_URL) ||
  (clean(process.env.HELIUS_API_KEY) ? `https://mainnet.helius-rpc.com/?api-key=${clean(process.env.HELIUS_API_KEY)}` : "https://api.mainnet-beta.solana.com");
export const SOLANA_RPC_LABEL = SOLANA_RPC.includes("helius") ? "Helius RPC" : SOLANA_RPC.includes("mainnet-beta") ? "Solana public RPC" : "Solana RPC";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function rpc<T = any>(method: string, params: unknown[]): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const r = await fetch(SOLANA_RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: ctrl.signal,
      cache: "no-store",
    });
    const j = await r.json();
    if (j.error) throw new Error(`${method}: ${j.error.message ?? JSON.stringify(j.error)}`);
    return j.result as T;
  } finally {
    clearTimeout(timer);
  }
}

const TTL = 10 * 60_000;
const mintCache = new Map<string, { at: number; v: SolanaMintFacts | null }>();
const holdersCache = new Map<string, { at: number; v: number | null }>();

/** Mint facts, cached 10 minutes. null = account is not a mint; throws if the RPC is unreachable. */
export async function getMintFacts(mint: string): Promise<SolanaMintFacts | null> {
  const hit = mintCache.get(mint);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  const v = parseMintAccount(await rpc("getAccountInfo", [mint, { encoding: "jsonParsed", commitment: "confirmed" }]));
  mintCache.set(mint, { at: Date.now(), v });
  return v;
}

/**
 * % of supply in the 10 largest token accounts. Approximate: pool vaults count as holders.
 * Only used when CoinGecko has no holder distribution for the token.
 */
export async function getTop10Pct(mint: string, supplyRaw: string): Promise<number | null> {
  const hit = holdersCache.get(mint);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  const v = top10SharePct(await rpc("getTokenLargestAccounts", [mint, { commitment: "confirmed" }]), supplyRaw);
  holdersCache.set(mint, { at: Date.now(), v });
  return v;
}
