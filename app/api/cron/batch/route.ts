// Rug Radar batch (every 4 h → 6 a day): Authorization: Bearer $CRON_SECRET.
// Call again while any network answers done:false (each call works ~40 s and saves its progress).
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
  // One time budget for all networks: each gets an equal share of what is left, so a network that is done frees its time.
  const end = Date.now() + 40_000;
  const runs = [];
  for (const [i, n] of BATCH_NETWORKS.entries()) {
    const deadlineMs = Math.floor((end - Date.now()) / (BATCH_NETWORKS.length - i));
    runs.push(await runBatch(n, { deadlineMs, force }).catch((e) => ({ network: n, done: false, error: (e as Error).message })));
  }
  return NextResponse.json({ ok: true, at: new Date().toISOString(), done: runs.every((r) => r.done), runs });
}
