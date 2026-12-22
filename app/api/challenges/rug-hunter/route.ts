// Rug Hunter Weekly API.
//   GET  ?week=2026-W52  → pool of pickable tokens, leaderboard, and (signed in) your picks
//   POST { network, address, call: "RUG" | "LIVE" }  → lock in a call (Phantom sign-in required)
import { NextRequest, NextResponse, after } from "next/server";
import { BATCH_NETWORKS, ensureCurrentBatch } from "@/lib/server/batch";
import { sessionAddress } from "@/lib/server/session";
import { GameError, gameState, makePick } from "@/lib/server/rug-hunter";
import { clientIp, rateLimit } from "@/lib/server/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const rl = rateLimit(clientIp(req.headers));
  if (!rl.ok) return NextResponse.json({ error: "too many requests" }, { status: 429, headers: { "retry-after": String(rl.retryAfter) } });
  try {
    // the pick pool comes from the 4-hour Rug Radar batches: start this slot's batch in the background if missing
    after(() => Promise.allSettled((BATCH_NETWORKS as string[]).map((n) => ensureCurrentBatch(n))));
    const wallet = await sessionAddress(req);
    return NextResponse.json(await gameState(wallet, new URL(req.url).searchParams.get("week") ?? undefined));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const wallet = await sessionAddress(req);
  if (!wallet) return NextResponse.json({ error: "sign in with Phantom to play" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { network?: string; address?: string; call?: string };
  const network = String(b.network ?? "").toLowerCase();
  let address = String(b.address ?? "").trim();
  if (!/^[a-z0-9-]{2,20}$/.test(network) || !address) return NextResponse.json({ error: "network and address are required" }, { status: 400 });
  if (network !== "solana") address = address.toLowerCase();
  try {
    const pick = await makePick(wallet, network, address, b.call === "RUG" ? "RUG" : b.call === "LIVE" ? "LIVE" : (b.call as never));
    return NextResponse.json({ ok: true, pick });
  } catch (e) {
    const status = e instanceof GameError ? e.status : 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
