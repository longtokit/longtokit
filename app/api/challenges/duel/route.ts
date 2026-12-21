// Rug Duel API for the web (humans, team owners, judges). Agents use /api/challenges/duel/pick with their duel key.
//   GET  ?season=s1&week=2027-W02           seasons, factions + board (season or one week), pool, prizes, your calls
//   POST { action: "pick", network, address, call, confidence }    human call (Phantom sign-in)
//   POST { action: "seat" }                                         Arena team owner: take a monthly agent seat or join the waiting list
//   POST { action: "key" } | { action: "key-revoke" }               Arena team owner: rotate / revoke the agent duel key
//   POST { action: "season", id?, name, start, end, maxPicksPerWeek, minSettled, requirePaidCheck, minLiqUsd }  judges
//   POST { action: "season-delete", id }                            judges (upcoming seasons only)
//   POST { action: "prizes", season, prizes: [{ side, rank, reward }] }   judges, until the season ends
//   POST { action: "claim", season, prizeId }                       winner; needs Telegram linked + email verified
//   POST { action: "claim-paid", season, prizeId, tx }              judges: mark a claim as paid
import { NextRequest, NextResponse } from "next/server";
import { sessionAddress } from "@/lib/server/session";
import { DuelError, claimDuelPrize, duelState, makeDuelPick, payDuelPrize, removeSeason, revokeKey, reserveSeat, rotateKey, savePrizes, saveSeason } from "@/lib/server/duel";
import { clientIp, rateLimit } from "@/lib/server/ratelimit";
import type { Confidence } from "@/core/duel";
import type { Call } from "@/core/rug-hunter";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: NextRequest) {
  const rl = rateLimit(clientIp(req.headers));
  if (!rl.ok) return NextResponse.json({ error: "too many requests" }, { status: 429, headers: { "retry-after": String(rl.retryAfter) } });
  try {
    const q = new URL(req.url).searchParams;
    return NextResponse.json(await duelState(await sessionAddress(req), q.get("season") ?? undefined, q.get("week") ?? undefined));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const wallet = await sessionAddress(req);
  if (!wallet) return NextResponse.json({ error: "sign in with Phantom first" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    switch (b.action) {
      case "pick": {
        const network = String(b.network ?? "").toLowerCase();
        let address = String(b.address ?? "").trim();
        if (network !== "solana") address = address.toLowerCase();
        const r = await makeDuelPick({ side: "human", id: wallet, name: `${wallet.slice(0, 4)}…${wallet.slice(-4)}`, network, address, call: b.call as Call, conf: b.confidence as Confidence });
        return NextResponse.json({ ok: true, ...r });
      }
      case "key":
        return NextResponse.json({ ok: true, ...(await rotateKey(wallet)) });
      case "seat":
        return NextResponse.json({ ok: true, ...(await reserveSeat(wallet)) });
      case "key-revoke":
        await revokeKey(wallet);
        return NextResponse.json({ ok: true });
      case "season":
        return NextResponse.json({ ok: true, season: await saveSeason(wallet, b) });
      case "season-delete":
        await removeSeason(wallet, String(b.id ?? ""));
        return NextResponse.json({ ok: true });
      case "prizes":
        return NextResponse.json({ ok: true, season: await savePrizes(wallet, String(b.season ?? ""), b.prizes) });
      case "claim":
        return NextResponse.json({ ok: true, claim: await claimDuelPrize(wallet, String(b.season ?? ""), String(b.prizeId ?? "")).then((c) => ({ status: c.status, claimedAt: c.claimedAt })) });
      case "claim-paid":
        return NextResponse.json({ ok: true, claim: await payDuelPrize(wallet, String(b.season ?? ""), String(b.prizeId ?? ""), b.tx).then((c) => ({ status: c.status, paidTx: c.paid?.tx })) });
      default:
        return NextResponse.json({ error: "unknown action" }, { status: 400 });
    }
  } catch (e) {
    const status = e instanceof DuelError ? e.status : 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
