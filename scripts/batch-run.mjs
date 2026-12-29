// Build the current Rug Radar batch (100 tokens, every 4 h) by calling /api/cron/batch until it is done.
// Usage: npm run batch [-- <base-url>] [--force]
import { readFileSync, existsSync } from "node:fs";
for (const f of [".env.local", ".env"]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/\s+#.*$/, "").replace(/^["']|["']$/g, "");
  }
}
const args = process.argv.slice(2);
const force = args.includes("--force");
const base = (args.find((a) => !a.startsWith("--")) ?? process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
if (!process.env.CRON_SECRET) {
  console.error("Set CRON_SECRET in .env.local first (npm run deploy:env creates one).");
  process.exit(1);
}
for (let i = 1; i <= 25; i++) {
  const url = `${base}/api/cron/batch${force && i === 1 ? "?force=1" : ""}`;
  const r = await fetch(url, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }).catch((e) => {
    console.error(`Cannot reach ${base}:`, e.cause?.code ?? e.message);
    process.exit(1);
  });
  const j = await r.json().catch(() => ({}));
  for (const run of j.runs ?? []) console.log(`[${i}] ${run.network} ${run.id ?? ""}: ${run.scored ?? 0}/${run.of ?? "?"} scored${run.left ? `, ${run.left} left` : ""}${run.error ? `, error: ${run.error}` : ""}`);
  if (r.status === 504) { console.log(`[${i}] 504: the server ran out of time, calling again`); continue; }
  if (!r.ok) { console.error(r.status, JSON.stringify(j)); process.exit(1); }
  if (j.done) { console.log("done"); process.exit(0); }
}
console.error("not finished after 25 calls; run again");
process.exit(1);
