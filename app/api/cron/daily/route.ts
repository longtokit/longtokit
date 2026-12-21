// The one Vercel Cron job (Hobby allows daily): accuracy tracker + watchlist alerts.
import { NextRequest, NextResponse } from "next/server";
import { cronAuthorized, markCronRun, runOutcomes } from "@/lib/server/cron";
import { checkAll, siteUrl } from "@/lib/server/alerts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const a = cronAuthorized(req);
  if (!a.ok) return NextResponse.json({ error: a.error }, { status: a.status });
  await markCronRun("daily");
  const outcomes = await runOutcomes(22_000).catch((e) => ({ error: (e as Error).message }));
  const alerts = await checkAll(siteUrl(new URL(req.url).origin), 25_000).catch((e) => ({ error: (e as Error).message }));
  return NextResponse.json({ ok: true, at: new Date().toISOString(), outcomes, alerts });
}
