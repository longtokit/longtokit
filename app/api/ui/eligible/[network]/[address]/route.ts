import { airdropPlan } from "@/lib/server/airdrop";
import { json } from "@/lib/server/x402";

export const dynamic = "force-dynamic";
export const GET = json(async (req) => {
  const u = new URL(req.url);
  const parts = u.pathname.split("/").filter(Boolean);
  return airdropPlan(parts[3], parts[4].toLowerCase(), Number(u.searchParams.get("minUsd") ?? 100), Number(u.searchParams.get("winners") ?? 5));
});
