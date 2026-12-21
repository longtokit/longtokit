// Accuracy tracker run (call hourly from any cron service): Authorization: Bearer $CRON_SECRET
import { NextRequest, NextResponse } from "next/server";
import { cronAuthorized, markCronRun, runOutcomes } from "@/lib/server/cron";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const a = cronAuthorized(req);
  if (!a.ok) return NextResponse.json({ error: a.error }, { status: a.status });
  await markCronRun("outcomes");
  return NextResponse.json({ ok: true, at: new Date().toISOString(), ...(await runOutcomes(40_000)) });
}
