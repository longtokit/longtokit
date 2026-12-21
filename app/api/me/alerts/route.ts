// Alert settings for the signed-in wallet: link Telegram, send a test, check now, toggle, unlink.
import { NextRequest, NextResponse } from "next/server";
import { sessionAddress } from "@/lib/server/session";
import { ensureUser, saveUser } from "@/lib/server/users";
import { botUsername, getUpdates, sendMessage, TELEGRAM_ON } from "@/lib/server/telegram";
import { checkUser, linkChat, newLinkCode, pendingCode, siteUrl } from "@/lib/server/alerts";
import { get, set } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function view(address: string) {
  const u = await ensureUser(address);
  return {
    address,
    telegramConfigured: TELEGRAM_ON,
    telegram: u.telegram ? { name: u.telegram.name ?? null, linkedAt: u.telegram.linkedAt } : null,
    alerts: u.alerts,
    watching: u.watchlist.length,
    lastCheckAt: u.lastCheckAt ?? null,
    pending: !u.telegram && TELEGRAM_ON ? await pendingLink(address) : null,
  };
}
async function pendingLink(address: string) {
  const code = await pendingCode(address);
  if (!code) return null;
  try {
    return { code, url: `https://t.me/${await botUsername()}?start=${code}` };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const a = await sessionAddress(req);
  if (!a) return NextResponse.json({ error: "sign in with Phantom first" }, { status: 401 });
  return NextResponse.json(await view(a));
}

export async function POST(req: NextRequest) {
  const a = await sessionAddress(req);
  if (!a) return NextResponse.json({ error: "sign in with Phantom first" }, { status: 401 });
  const { action, enabled } = (await req.json().catch(() => ({}))) as { action?: string; enabled?: boolean };
  const site = siteUrl(new URL(req.url).origin);
  try {
    switch (action) {
      case "link": {
        if (!TELEGRAM_ON) throw new Error("TELEGRAM_BOT_TOKEN is not set on the server");
        const code = await newLinkCode(a);
        return NextResponse.json({ ...(await view(a)), pending: { code, url: `https://t.me/${await botUsername()}?start=${code}` } });
      }
      case "confirm": {
        // webhook mode links instantly; polling mode (local dev) looks for "/start <code>" here
        let u = await ensureUser(a);
        if (!u.telegram) {
          const code = await pendingCode(a);
          if (!code) throw new Error("No pending link: press “Connect Telegram” again.");
          let updates;
          try {
            updates = await getUpdates(((await get<number>("tg:offset")) ?? 0) || undefined);
          } catch (e) {
            if ((e as { code?: number }).code === 409) throw new Error("The bot uses a webhook: wait a few seconds, then refresh.");
            throw e;
          }
          for (const up of updates) {
            const m = up.message?.text?.match(/^\/start\s+(\S+)/);
            if (m && m[1] === code) await linkChat(code, { id: up.message!.chat.id, name: up.message!.chat.username ?? up.message!.chat.first_name ?? up.message!.chat.title });
          }
          if (updates.length) await set("tg:offset", updates[updates.length - 1].update_id + 1);
          u = await ensureUser(a);
          if (!u.telegram) throw new Error("Not linked yet: open the link, press Start in Telegram, then confirm.");
          await sendMessage(u.telegram.chatId, "✅ <b>LongToKit</b>: this chat will receive watchlist alerts.");
        }
        return NextResponse.json(await view(a));
      }
      case "test": {
        const u = await ensureUser(a);
        if (!u.telegram) throw new Error("Telegram is not linked");
        await sendMessage(u.telegram.chatId, `🔔 <b>LongToKit</b> test alert. Watching ${u.watchlist.length} token(s).\n${site}/watchlist`);
        return NextResponse.json(await view(a));
      }
      case "check": {
        const u = await ensureUser(a);
        const last = u.lastCheckAt ?? 0;
        if (Date.now() - last < 30_000) throw new Error("Checked less than 30 seconds ago");
        const result = await checkUser(u, site);
        return NextResponse.json({ ...(await view(a)), result });
      }
      case "toggle": {
        const u = await ensureUser(a);
        u.alerts.enabled = enabled ?? !u.alerts.enabled;
        await saveUser(u);
        return NextResponse.json(await view(a));
      }
      case "unlink": {
        const u = await ensureUser(a);
        delete u.telegram;
        await saveUser(u);
        await import("@/lib/server/stats").then((m) => m.trackTelegram(a, false)).catch(() => undefined);
        return NextResponse.json(await view(a));
      }
      default:
        return NextResponse.json({ error: "unknown action" }, { status: 400 });
    }
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
