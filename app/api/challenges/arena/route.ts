// Agent Arena API.
//   GET                                   season, both leaderboards, and (signed in) your team + stats
//   POST { action: "team", name, framework, repo?, demo?, about? }   create or edit your team (Phantom sign-in)
//   POST { action: "judge", teamId, completeness, creativity, note? } judges only (ARENA_JUDGES)
import { NextRequest, NextResponse } from "next/server";
import { sessionAddress } from "@/lib/server/session";
import { ArenaError, arenaState, judgeTeam, saveTeam } from "@/lib/server/arena";
import { clientIp, rateLimit } from "@/lib/server/ratelimit";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const rl = rateLimit(clientIp(req.headers));
  if (!rl.ok) return NextResponse.json({ error: "too many requests" }, { status: 429, headers: { "retry-after": String(rl.retryAfter) } });
  try {
    return NextResponse.json(await arenaState(await sessionAddress(req)));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const wallet = await sessionAddress(req);
  if (!wallet) return NextResponse.json({ error: "sign in with Phantom first" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    if (b.action === "team") return NextResponse.json({ ok: true, team: await saveTeam(wallet, b) });
    if (b.action === "judge") return NextResponse.json({ ok: true, team: await judgeTeam(wallet, String(b.teamId ?? ""), b) });
    return NextResponse.json({ error: "unknown action" }, { status: 400 });
  } catch (e) {
    const status = e instanceof ArenaError ? e.status : 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
