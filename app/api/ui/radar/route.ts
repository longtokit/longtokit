import { NextRequest, after } from "next/server";
import { radar } from "@/lib/server/data";
import { json } from "@/lib/server/x402";

export const dynamic = "force-dynamic";
// room for the background batch build below
export const maxDuration = 60;

export const GET = json(async (req: NextRequest) => {
  const network = new URL(req.url).searchParams.get("network") ?? "base";
  // keep the 4-hour batch fresh even without a cron: build or continue it after the response is sent
  after(() => import("@/lib/server/batch").then((m) => m.ensureCurrentBatch(network)).catch(() => undefined));
  return radar(network);
});
