// tsx does not read .env files: load .env then .env.local (inline "# comments" allowed), without overriding real env vars.
import { existsSync, readFileSync } from "node:fs";
for (const file of [".env", ".env.local"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!m || process.env[m[1]]) continue;
    let v = m[2].trim();
    if (/^["']/.test(v)) v = v.slice(1, v.indexOf(v[0], 1));
    else v = v.split(/\s+#/)[0].replace(/^#.*/, "").trim();
    if (v) process.env[m[1]] = v;
  }
}
export const SOLANA_DEVNET = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
export const SOLANA_MAINNET = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
export const RPC_BY_NETWORK: Record<string, string> = {
  [SOLANA_DEVNET]: process.env.SOLANA_DEVNET_RPC_URL || "https://api.devnet.solana.com",
  [SOLANA_MAINNET]: process.env.SOLANA_PAYER_RPC_URL || process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com",
};
export const USDC_BY_NETWORK: Record<string, string> = {
  [SOLANA_DEVNET]: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
  [SOLANA_MAINNET]: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
};
export const cluster = (network: string) => (network === SOLANA_DEVNET ? "?cluster=devnet" : "");
