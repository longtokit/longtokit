// Scheduled re-check of every linked watchlist. Call with:  Authorization: Bearer $CRON_SECRET
// (Vercel Cron sends this header automatically when CRON_SECRET is set.)
import { NextRequest, NextResponse } from "next/server";
import { checkAll, siteUrl } from "@/lib/server/alerts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const out = await checkAll(siteUrl(new URL(req.url).origin));
  return NextResponse.json({ ok: true, at: new Date().toISOString(), ...out });
}
