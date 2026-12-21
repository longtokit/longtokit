import { NextRequest, NextResponse } from "next/server";
import { sessionAddress } from "@/lib/server/session";
import { cleanWatchlist, ensureUser, saveUser } from "@/lib/server/users";

export const dynamic = "force-dynamic";
const unauth = () => NextResponse.json({ error: "sign in with Phantom first" }, { status: 401 });

export async function GET(req: NextRequest) {
  const a = await sessionAddress(req);
  if (!a) return unauth();
  const u = await ensureUser(a);
  return NextResponse.json({ items: u.watchlist });
}

/** Replaces the server copy with the browser's list (the browser merges first). */
export async function PUT(req: NextRequest) {
  const a = await sessionAddress(req);
  if (!a) return unauth();
  const b = (await req.json().catch(() => ({}))) as { items?: unknown };
  const u = await ensureUser(a);
  u.watchlist = cleanWatchlist(b.items);
  await saveUser(u);
  return NextResponse.json({ items: u.watchlist });
}
