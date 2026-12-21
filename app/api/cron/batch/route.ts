// Rug Radar batch (every 4 h → 6 a day): Authorization: Bearer $CRON_SECRET.
// Call again while any network answers done:false (each call works ~45 s, then saves its progress).
// ?force=1 rebuilds the current slot's batch from fresh candidates.
import { NextRequest, NextResponse } from "next/server";
import { cronAuthorized, markCronRun } from "@/lib/server/cron";
import { BATCH_NETWORKS, runBatch } from "@/lib/server/batch";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const a = cronAuthorized(req);
  if (!a.ok) return NextResponse.json({ error: a.error }, { status: a.status });
  await markCronRun("batch");
  const force = new URL(req.url).searchParams.get("force") === "1";
  const per = Math.floor(45_000 / Math.max(1, BATCH_NETWORKS.length));
  const runs = [];
  for (const n of BATCH_NETWORKS) runs.push(await runBatch(n, { deadlineMs: per, force }).catch((e) => ({ network: n, done: false, error: (e as Error).message })));
  return NextResponse.json({ ok: true, at: new Date().toISOString(), done: runs.every((r) => r.done), runs });
}
