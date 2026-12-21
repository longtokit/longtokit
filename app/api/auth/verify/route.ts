import { NextRequest, NextResponse } from "next/server";
import { COOKIE, hostOf, makeCookie, verifySignIn } from "@/lib/server/session";
import { ensureUser } from "@/lib/server/users";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { address?: string; message?: string; signature?: string };
  try {
    const address = await verifySignIn(hostOf(req), String(b.address ?? ""), String(b.message ?? ""), String(b.signature ?? ""));
    await ensureUser(address);
    const c = await makeCookie(address);
    const res = NextResponse.json({ address });
    res.cookies.set(COOKIE, c.value, { httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:", path: "/", maxAge: c.maxAge });
    return res;
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 401 });
  }
}
