// Solana Mainnet readiness for /setup. Public, read-only: statuses + names of missing env vars, never secret values.
import { NextResponse, type NextRequest } from "next/server";
import { solanaReadiness } from "@/lib/server/readiness";
import { clientIp, rateLimit } from "@/lib/server/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: NextRequest) {
  const rl = rateLimit(clientIp(req.headers));
  if (!rl.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "retry-after": String(rl.retryAfter) } });
  const host = req.nextUrl.hostname;
  const fresh = req.nextUrl.searchParams.get("fresh") === "1" && (host === "localhost" || host === "127.0.0.1");
  return NextResponse.json(await solanaReadiness(fresh), { headers: { "cache-control": "no-store" } });
}
