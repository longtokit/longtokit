// Email verification for the signed-in wallet (needed to claim challenge prizes).
//   GET                                   { email: masked | null, configured }
//   POST { action: "send", email }        send a 6-digit code (dev without provider: devCode in the answer)
//   POST { action: "verify", code }       confirm
//   POST { action: "remove" }             forget the email
import { NextRequest, NextResponse } from "next/server";
import { sessionAddress } from "@/lib/server/session";
import { EMAIL_ON, EmailError, confirmEmail, removeEmail, startEmailVerify } from "@/lib/server/email";
import { getUser } from "@/lib/server/users";
import { maskEmail } from "@/core/prizes";

export const dynamic = "force-dynamic";
const unauth = () => NextResponse.json({ error: "sign in with Phantom first" }, { status: 401 });

export async function GET(req: NextRequest) {
  const a = await sessionAddress(req);
  if (!a) return unauth();
  const u = await getUser(a);
  return NextResponse.json({ email: u?.email ? maskEmail(u.email.address) : null, verifiedAt: u?.email?.verifiedAt ?? null, configured: EMAIL_ON });
}

export async function POST(req: NextRequest) {
  const a = await sessionAddress(req);
  if (!a) return unauth();
  const b = (await req.json().catch(() => ({}))) as { action?: string; email?: string; code?: string };
  try {
    if (b.action === "send") {
      const r = await startEmailVerify(a, b.email);
      return NextResponse.json({ ok: true, email: maskEmail(r.email), devCode: r.devCode });
    }
    if (b.action === "verify") {
      const e = await confirmEmail(a, b.code);
      return NextResponse.json({ ok: true, email: maskEmail(e.address), verifiedAt: e.verifiedAt });
    }
    if (b.action === "remove") {
      await removeEmail(a);
      return NextResponse.json({ ok: true, email: null });
    }
    return NextResponse.json({ error: "unknown action" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: e instanceof EmailError ? e.status : 500 });
  }
}
