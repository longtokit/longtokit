// Telegram Bot API (alerts). Needs TELEGRAM_BOT_TOKEN from @BotFather.
import "server-only";

const clean = (v?: string) => (v ?? "").replace(/\s+#.*$/, "").trim();
const TOKEN = clean(process.env.TELEGRAM_BOT_TOKEN);
const API = clean(process.env.TELEGRAM_API_URL) || "https://api.telegram.org";
export const TELEGRAM_ON = !!TOKEN;

export type TgUpdate = { update_id: number; message?: { text?: string; chat: { id: number; first_name?: string; username?: string; title?: string } } };

async function call<T>(method: string, body?: unknown): Promise<T> {
  if (!TOKEN) throw new Error("TELEGRAM_BOT_TOKEN is not set on the server");
  const r = await fetch(`${API}/bot${TOKEN}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}), cache: "no-store" });
  const j = (await r.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string; error_code?: number };
  if (!j.ok) {
    const e = new Error(`Telegram ${method}: ${j.description ?? r.status}`) as Error & { code?: number };
    e.code = j.error_code ?? r.status;
    throw e;
  }
  return j.result as T;
}

let me: Promise<{ username: string }> | null = null;
export const botUsername = async () => (await (me ??= call<{ username: string }>("getMe").catch((e) => ((me = null), Promise.reject(e))))).username;

export const sendMessage = (chatId: number, html: string) =>
  call("sendMessage", { chat_id: chatId, text: html, parse_mode: "HTML", link_preview_options: { is_disabled: true } });

/** Polling fallback (local dev, no public webhook). Fails with 409 while a webhook is set. */
export const webhookInfo = () => call<{ url: string; pending_update_count: number; last_error_message?: string; last_error_date?: number }>("getWebhookInfo");
export const getUpdates = (offset?: number) => call<TgUpdate[]>("getUpdates", { offset, timeout: 0, allowed_updates: ["message"] });

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
