// Optional Telegram webhook (production). Register it once:
//   curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook?url=$SITE/api/telegram/webhook&secret_token=$TELEGRAM_WEBHOOK_SECRET"
import { NextRequest, NextResponse } from "next/server";
import { linkChat } from "@/lib/server/alerts";
import { sendMessage, type TgUpdate } from "@/lib/server/telegram";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const secret = (process.env.TELEGRAM_WEBHOOK_SECRET ?? "").trim();
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret) return NextResponse.json({ ok: false }, { status: 401 });
  const up = (await req.json().catch(() => ({}))) as TgUpdate;
  const msg = up.message;
  const m = msg?.text?.match(/^\/start(?:\s+(\S+))?/);
  if (msg && m) {
    const chat = msg.chat;
    const linked = m[1] ? await linkChat(m[1], { id: chat.id, name: chat.username ?? chat.first_name ?? chat.title }) : null;
    await sendMessage(
      chat.id,
      linked ? "✅ <b>LongToKit</b>: this chat will receive watchlist alerts." : "Open LongToKit → Watchlist → “Connect Telegram” to get a personal link.",
    ).catch(() => undefined);
  }
  return NextResponse.json({ ok: true });
}
