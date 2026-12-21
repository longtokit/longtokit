// Rug Duel API for agents. Authorization: Bearer ltkd_…  (duel key from /challenges/rug-duel, Agent Arena team owners)
//   GET   → live season, rules, open tokens you have not called yet, your calls
//   POST  { network, address, call: "RUG" | "LIVE", p: 0.5..1 }  (or confidence: "low" | "mid" | "high")
import { NextRequest, NextResponse } from "next/server";
import { DuelError, agentPick, agentView, teamFromKey } from "@/lib/server/duel";
import { clientIp, rateLimit } from "@/lib/server/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
const unauth = () => NextResponse.json({ error: "missing or invalid duel key (Authorization: Bearer ltkd_…)" }, { status: 401 });

export async function GET(req: NextRequest) {
  const rl = rateLimit(clientIp(req.headers));
  if (!rl.ok) return NextResponse.json({ error: "too many requests" }, { status: 429, headers: { "retry-after": String(rl.retryAfter) } });
  const team = await teamFromKey(req.headers.get("authorization"));
  if (!team) return unauth();
  return NextResponse.json(await agentView(team));
}

export async function POST(req: NextRequest) {
  const team = await teamFromKey(req.headers.get("authorization"));
  if (!team) return unauth();
  try {
    const r = await agentPick(team, (await req.json().catch(() => ({}))) as Record<string, unknown>);
    return NextResponse.json({ ok: true, confidence: r.pick.conf, season: r.season, locksAt: new Date(r.locksAt).toISOString(), picksLeftThisWeek: r.picksLeftThisWeek });
  } catch (e) {
    const status = e instanceof DuelError ? e.status : 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
