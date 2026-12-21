// Scan the files you are about to publish for secrets. Prints file:line and a MASKED match only.
// Usage: node scripts/secret-scan.mjs        (exit code 1 if anything is found)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", ".data", ".vercel", "dist", "artifacts", "cache", "typechain-types", "_to_delete", "coverage"]);
const SKIP_FILES = /(^|\/)\.env(\..*)?$|\.cre_build_tmp\.js$|\.zip$|\.png$|\.jpe?g$|\.gif$|\.ico$|\.woff2?$|\.lock$|package-lock\.json$|\.wasm$|\.mp4$/;
const ALLOW_FILES = /\.env\.example$/;
const RULES = [
  { name: "EVM private key", re: /(?<![0-9a-fA-F])0x[0-9a-fA-F]{64}(?![0-9a-fA-F])/g },
  { name: "Solana secret key (base58, 64 bytes)", re: /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{86,90}(?![1-9A-HJ-NP-Za-km-z])/g },
  { name: "CoinGecko API key", re: /CG-[A-Za-z0-9]{20,}/g },
  { name: "Telegram bot token", re: /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/g },
  { name: "Helius / RPC api-key in URL", re: /api[-_]?key=[A-Za-z0-9-]{20,}/gi },
  { name: "Generic secret assignment", re: /\b(?:PRIVATE_KEY|SECRET|TOKEN)\s*[:=]\s*["']?[A-Za-z0-9_\-+/]{24,}/g },
];
// 32-byte hex values that are public by design (tx hashes, keccak ids, content hashes) look like keys; list known ones here
const ALLOW_VALUES = new Set([
  "0x787d74caea10b2b357790d5b5247c2f63d1d91572a9846f780606e4d953677ae", // Chainlink VRF v2.5 key hash (Sepolia gas lane), public
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80", // Anvil/Hardhat default account #0 (local tests only), public
  ...(process.env.SECRET_SCAN_ALLOW ?? "").split(",").filter(Boolean),
]);

const mask = (s) => (s.length <= 12 ? "***" : `${s.slice(0, 6)}…${s.slice(-4)} (${s.length} chars)`);
const hits = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const rel = relative(ROOT, p);
    const st = statSync(p);
    if (st.isDirectory()) {
      if (!SKIP_DIRS.has(name)) walk(p);
      continue;
    }
    if (SKIP_FILES.test(rel) && !ALLOW_FILES.test(rel)) continue;
    if (st.size > 2_000_000) continue;
    const lines = readFileSync(p, "utf8").split("\n");
    lines.forEach((line, i) => {
      for (const r of RULES) {
        for (const m of line.matchAll(r.re)) {
          if (ALLOW_VALUES.has(m[0])) continue;
          hits.push(`${rel}:${i + 1}  ${r.name}  ${mask(m[0])}`);
        }
      }
    });
  }
}
walk(ROOT);
if (hits.length) {
  console.log(`Possible secrets (${hits.length}). Review each; tx hashes / public hashes can be allow-listed with SECRET_SCAN_ALLOW=0x..,0x..`);
  for (const h of hits) console.log("  " + h);
  process.exit(1);
}
console.log("No secrets found in publishable files (.env*, node_modules, build output skipped).");
