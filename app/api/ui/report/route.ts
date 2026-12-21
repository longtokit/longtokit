// Builds the same LongToOracle report payload the CRE workflow produces (core/report.ts).
import { NextRequest } from "next/server";
import { buildReportPayload } from "@/lib/server/data";
import { json } from "@/lib/server/x402";

export const dynamic = "force-dynamic";
export const POST = json(async (req: NextRequest) => {
  const body = (await req.json()) as { tokens: { network: string; address: string }[] };
  return buildReportPayload(body.tokens ?? []);
});
