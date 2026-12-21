// Hall of Hunters: GET → this week's cross-challenge board (XP), last week's podium, Rug Duel season, Agent Arena top.
import { NextRequest, NextResponse } from "next/server";
import { leaderboard } from "@/lib/server/leaderboard";
import { sessionAddress } from "@/lib/server/session";
import { clientIp, rateLimit } from "@/lib/server/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: NextRequest) {
  const rl = rateLimit(clientIp(req.headers));
  if (!rl.ok) return NextResponse.json({ error: "too many requests" }, { status: 429, headers: { "retry-after": String(rl.retryAfter) } });
  const wallet = await sessionAddress(req).catch(() => null);
  return NextResponse.json(await leaderboard(wallet), { headers: { "cache-control": "no-store" } });
}
