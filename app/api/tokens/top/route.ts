// GET /api/tokens/top?network=base|solana&n=10 → the most traded real tokens on that mainnet (CoinGecko onchain).
import { NextRequest } from "next/server";
import { topTokens } from "@/lib/server/data";
import { json } from "@/lib/server/x402";

export const dynamic = "force-dynamic";
export const GET = json(async (req: NextRequest) => {
  const q = new URL(req.url).searchParams;
  return topTokens(q.get("network") ?? "base", Math.min(20, Math.max(1, Number(q.get("n") ?? 10) || 10)));
});
