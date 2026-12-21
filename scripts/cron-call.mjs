// Call a cron endpoint once.  Usage: node scripts/cron-call.mjs outcomes|alerts|daily [base-url]
import { readFileSync, existsSync } from "node:fs";
for (const f of [".env.local", ".env"]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/\s+#.*$/, "").replace(/^["']|["']$/g, "");
  }
}
const job = process.argv[2] ?? "daily";
const base = (process.argv[3] ?? process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
if (!process.env.CRON_SECRET) {
  console.error("Set CRON_SECRET in .env.local first (npm run deploy:env creates one).");
  process.exit(1);
}
const r = await fetch(`${base}/api/cron/${job}`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }).catch((e) => {
  console.error(`Cannot reach ${base}:`, e.cause?.code ?? e.message);
  process.exit(1);
});
console.log(r.status, JSON.stringify(await r.json(), null, 2));
