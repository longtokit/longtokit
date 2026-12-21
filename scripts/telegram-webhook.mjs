// Point your Telegram bot at the public site (instant linking in production). Prints no secret.
// Usage: node scripts/telegram-webhook.mjs https://<your-app>.vercel.app      (add --delete to go back to polling)
import { readFileSync, existsSync } from "node:fs";
const env = {};
for (const f of [".env", ".env.local"]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/\s+#.*$/, "").replace(/^["']|["']$/g, "");
  }
}
const token = process.env.TELEGRAM_BOT_TOKEN ?? env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET ?? env.TELEGRAM_WEBHOOK_SECRET;
if (!token) throw new Error("TELEGRAM_BOT_TOKEN missing in .env / .env.local");
const api = (m, q = {}) => fetch(`https://api.telegram.org/bot${token}/${m}?${new URLSearchParams(q)}`).then((r) => r.json());
if (process.argv.includes("--delete")) {
  console.log("deleteWebhook:", (await api("deleteWebhook")).ok);
} else {
  const site = (process.argv[2] ?? "").replace(/\/$/, "");
  if (!/^https:\/\//.test(site)) throw new Error("Pass the public https URL, e.g. https://longtokit.vercel.app");
  if (!secret) throw new Error("TELEGRAM_WEBHOOK_SECRET missing: run scripts/vercel-env.sh first (it creates one)");
  const r = await api("setWebhook", { url: `${site}/api/telegram/webhook`, secret_token: secret, allowed_updates: JSON.stringify(["message"]) });
  console.log("setWebhook:", r.ok, r.description ?? "");
}
const info = await api("getWebhookInfo");
console.log("webhook url:", info.result?.url || "(none: polling)", "· pending:", info.result?.pending_update_count ?? 0);
