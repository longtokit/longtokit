// Public, anonymous usage numbers + accuracy summary + Rug Radar batches.
import { NextResponse } from "next/server";
import { readStats } from "@/lib/server/stats";
import { readSummary } from "@/lib/server/outcomes";

export const dynamic = "force-dynamic";

export async function GET() {
  const [stats, accuracy, batches] = await Promise.all([
    readStats(30),
    readSummary(),
    import("@/lib/server/batch").then((m) => Promise.all(m.BATCH_NETWORKS.map((n) => m.batchStats(n)))).catch(() => []),
  ]);
  return NextResponse.json({ ...(stats as object), accuracy, batches }, { headers: { "cache-control": "public, max-age=60" } });
}
