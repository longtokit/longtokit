// Watchlist alerts: re-check each watched token, alert on verdict change (or a big score jump).
import "server-only";
import { analyze } from "./data";
import { esc, sendMessage, TELEGRAM_ON } from "./telegram";
import { getUser, saveUser, type UserRecord } from "./users";
import { get, set, take } from "./store";
import { randomBytes } from "node:crypto";

export type CheckRow = { network: string; address: string; symbol: string; verdict?: string; score?: number; prev?: { verdict: string; score: number }; changed: boolean; error?: string };
export type CheckResult = { checked: number; changed: number; sent: boolean; rows: CheckRow[] };

const MAX_TOKENS = 30;
const RANK: Record<string, number> = { SAFE: 0, CAUTION: 1, BLOCK: 2 };
const ICON = (v?: string) => (v === "BLOCK" ? "🔴" : v === "CAUTION" ? "🟠" : "🟢");

export function siteUrl(fallback?: string) {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "") || fallback || "https://app.longtokit.xyz";
}

export async function checkUser(u: UserRecord, site: string): Promise<CheckResult> {
  const rows: CheckRow[] = [];
  const items = u.watchlist.slice(0, MAX_TOKENS);
  // small concurrency: the analyzer already caches CoinGecko / RPC calls
  for (let i = 0; i < items.length; i += 4) {
    await Promise.all(
      items.slice(i, i + 4).map(async (it) => {
        try {
          const a = await analyze(it.network, it.address);
          const prev = u.last[it.address];
          const verdict = a.risk.verdict;
          const changed = !!prev && (prev.verdict !== verdict || Math.abs(prev.score - a.risk.score) >= u.alerts.scoreDelta);
          rows.push({ network: it.network, address: it.address, symbol: a.snapshot.symbol || it.symbol, verdict, score: a.risk.score, prev: prev && { verdict: prev.verdict, score: prev.score }, changed });
          u.last[it.address] = { verdict, score: a.risk.score, flags: a.risk.flagNames, at: Date.now() };
        } catch (e) {
          rows.push({ network: it.network, address: it.address, symbol: it.symbol, changed: false, error: (e as Error).message.slice(0, 120) });
        }
      }),
    );
  }
  // forget tokens no longer watched
  for (const k of Object.keys(u.last)) if (!u.watchlist.some((w) => w.address === k)) delete u.last[k];
  u.lastCheckAt = Date.now();

  const changes = rows.filter((r) => r.changed);
  let sent = false;
  if (changes.length && u.telegram && u.alerts.enabled && TELEGRAM_ON) {
    const lines = changes
      .sort((a, b) => (RANK[b.verdict ?? "SAFE"] ?? 0) - (RANK[a.verdict ?? "SAFE"] ?? 0))
      .map(
        (r) =>
          `${ICON(r.verdict)} <b>${esc(r.symbol)}</b> (${r.network}): ${r.prev!.verdict} → <b>${r.verdict}</b>, risk ${r.prev!.score} → ${r.score}\n<a href="${site}/t/${r.network}/${r.address}">${site.replace(/^https?:\/\//, "")}/t/${r.network}/${r.address.slice(0, 6)}…</a>`,
      );
    try {
      await sendMessage(u.telegram.chatId, `<b>LongToKit · Watchlist</b>\n\n${lines.join("\n\n")}\n\n<i>Automated analysis, not financial advice.</i>`);
      sent = true;
    } catch {
      /* chat blocked / bot removed: keep going */
    }
  }
  await saveUser(u);
  return { checked: rows.length, changed: changes.length, sent, rows };
}

export async function checkAll(site: string, deadlineMs = 50_000) {
  const { allUsers } = await import("./users");
  const t0 = Date.now();
  const out = { users: 0, tokens: 0, changed: 0, sent: 0, skipped: 0 };
  for (const a of await allUsers()) {
    if (Date.now() - t0 > deadlineMs) {
      out.skipped++;
      continue;
    }
    const u = await getUser(a);
    if (!u || !u.telegram || !u.alerts.enabled || !u.watchlist.length) continue;
    const r = await checkUser(u, site);
    out.users++;
    out.tokens += r.checked;
    out.changed += r.changed;
    out.sent += r.sent ? 1 : 0;
  }
  return out;
}

// ---- Telegram linking: one-time code in a t.me deep link (/start <code>) ----
export async function newLinkCode(address: string): Promise<string> {
  const code = randomBytes(9).toString("base64url");
  await set(`tglink:${code}`, address, 15 * 60);
  await set(`tgpending:${address}`, code, 15 * 60);
  return code;
}
export async function pendingCode(address: string) {
  return get<string>(`tgpending:${address}`);
}
/** Attach a chat to the user that owns `code`. Returns the address or null. */
export async function linkChat(code: string, chat: { id: number; name?: string }): Promise<string | null> {
  const address = await take<string>(`tglink:${code}`);
  if (!address) return null;
  const u = await getUser(address);
  if (!u) return null;
  u.telegram = { chatId: chat.id, name: chat.name, linkedAt: Date.now() };
  await saveUser(u);
  await import("./stats").then((m) => m.trackTelegram(address, true)).catch(() => undefined);
  await take(`tgpending:${address}`);
  return address;
}
