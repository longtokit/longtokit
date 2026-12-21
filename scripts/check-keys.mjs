// Show which WALLET ADDRESSES your .env keys belong to (never prints a key), and warn about risky setups.
// Usage: node scripts/check-keys.mjs
import { readFileSync, existsSync } from "node:fs";
import { privateKeyToAccount } from "viem/accounts";
import { base58 } from "@scure/base";

const MAIN_WALLETS = (process.env.MAIN_WALLETS ?? "0xE56C933BEbD453e9623528Dd31357aA16dC55717").toLowerCase().split(",");
const files = [".env", ".env.local", "cre/.env"].filter(existsSync);
const keys = [];
for (const f of files)
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]*(?:PRIVATE_KEY|SECRET_KEY)[A-Z0-9_]*)\s*=\s*(.+?)\s*(?:#.*)?$/);
    if (m && m[2]) keys.push({ file: f, name: m[1], value: m[2].replace(/^["']|["']$/g, "") });
  }
const seen = new Map();
for (const k of keys) {
  let addr = "?";
  let kind = "?";
  try {
    if (/^(0x)?[0-9a-fA-F]{64}$/.test(k.value)) {
      kind = "EVM";
      addr = privateKeyToAccount((k.value.startsWith("0x") ? k.value : `0x${k.value}`)).address;
    } else {
      const b = base58.decode(k.value);
      if (b.length === 64) {
        kind = "Solana";
        addr = base58.encode(b.slice(32));
      }
    }
  } catch {
    /* unreadable */
  }
  const warn = [];
  if (MAIN_WALLETS.includes(addr.toLowerCase())) warn.push("MAIN WALLET: replace with a low-balance test wallet");
  if (seen.has(addr) && addr !== "?") warn.push(`same wallet as ${seen.get(addr)}`);
  seen.set(addr, `${k.file}:${k.name}`);
  console.log(`${(k.file + ":" + k.name).padEnd(44)} ${kind.padEnd(7)} ${addr}${warn.length ? "   ⚠ " + warn.join("; ") : ""}`);
}
if (!keys.length) console.log("No *_PRIVATE_KEY / *_SECRET_KEY entries found.");
