// Admin: choose the market data provider. Only wallets in ADMIN_WALLETS, signed in with Phantom.
//   GET                      mode, active provider, CoinGecko pause, CoinMarketCap usage
//   POST { mode }            "auto" | "coingecko" | "coinmarketcap"
//   POST { action: "retry" } forget the CoinGecko pause and try it again now
import { NextRequest, NextResponse } from "next/server";
import { adminWallets, clearDown, HAS_CG, HAS_CMC, MODES, setMode, sourceStatus, type Mode } from "@/lib/server/data-source";
import { cmcUsage } from "@/lib/server/coinmarketcap";
import { sessionAddress } from "@/lib/server/session";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
const no = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { "cache-control": "no-store" } });

async function admin(req: NextRequest): Promise<{ wallet: string } | { deny: NextResponse }> {
  const wallet = await sessionAddress(req);
  if (!wallet) return { deny: no(401, "Sign in with Phantom first.") };
  const list = adminWallets();
  if (!list.length) return { deny: no(503, "ADMIN_WALLETS is not set on the server.") };
  if (!list.includes(wallet)) return { deny: no(403, "This wallet is not an admin.") };
  return { wallet };
}
async function status() {
  const [s, usage] = await Promise.all([sourceStatus(), HAS_CMC ? cmcUsage().catch((e) => ({ error: (e as Error).message })) : null]);
  return NextResponse.json({ ...s, usage }, { headers: { "cache-control": "no-store" } });
}

export async function GET(req: NextRequest) {
  const a = await admin(req);
  return "deny" in a ? a.deny : status();
}

export async function POST(req: NextRequest) {
  const a = await admin(req);
  if ("deny" in a) return a.deny;
  const b = (await req.json().catch(() => ({}))) as { mode?: Mode; action?: string };
  try {
    if (b.action === "retry") await clearDown();
    else if (b.mode && MODES.includes(b.mode)) {
      if (b.mode === "coinmarketcap" && !HAS_CMC) return no(400, "COINMARKETCAP_API_KEY is not set on the server.");
      if (b.mode === "coingecko" && !HAS_CG) return no(400, "COINGECKO_API_KEY is not set on the server.");
      await setMode(b.mode, a.wallet);
    } else return no(400, `mode must be one of ${MODES.join(", ")}`);
  } catch (e) {
    return no(502, `Could not save the setting: ${(e as Error).message}`);
  }
  return status();
}
