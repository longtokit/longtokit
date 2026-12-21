import { NextRequest, NextResponse } from "next/server";
import { buildMessage, hostOf, newNonce, originOf } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Returns the exact text the wallet should sign (Sign-In With Solana style). */
export async function GET(req: NextRequest) {
  const address = (new URL(req.url).searchParams.get("address") ?? "").trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return NextResponse.json({ error: "address must be a Solana public key" }, { status: 400 });
  // Issued At 30 s in the past: Phantom rejects an issued-at in the future if the phone/computer clock runs a little behind
  const now = Date.now();
  const message = buildMessage({
    domain: hostOf(req),
    origin: originOf(req),
    address,
    nonce: await newNonce(),
    issuedAt: new Date(now - 30_000).toISOString(),
    expiresAt: new Date(now + 10 * 60_000).toISOString(),
  });
  return NextResponse.json({ message });
}
