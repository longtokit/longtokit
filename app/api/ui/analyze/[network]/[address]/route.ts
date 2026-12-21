// Free endpoint used by the dashboard itself (the paid x402 twins live under /api/risk, /api/sanity, /api/airdrop).
import { analyze } from "@/lib/server/data";
import { normAddr } from "@/core/networks";
import { json } from "@/lib/server/x402";
import { track } from "@/lib/server/stats";

export const dynamic = "force-dynamic";
export const GET = json(async (req) => {
  const parts = new URL(req.url).pathname.split("/").filter(Boolean); // api ui analyze network address
  const a = await analyze(parts[3], normAddr(parts[3], decodeURIComponent(parts[4])));
  track(req, req.headers.get("x-longtokit-client") ? "free_api" : "ui", a.risk.verdict, {}, a.snapshot.address);
  return a;
});
