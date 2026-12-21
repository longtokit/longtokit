// API index: what api.longtokit.xyz/ (and /api) answers. Lists the main routes for agents.
import { NextResponse } from "next/server";
import { urls } from "@/lib/hosts";

export const dynamic = "force-static";

export function GET() {
  const u = urls();
  const base = u.api || "";
  return NextResponse.json({
    name: "LongToKit API",
    description: "Pre-trade rug-risk checks for Solana and Base tokens, for AI agents. SAFE, CAUTION or BLOCK with reasons.",
    base: base || "(this host)",
    docs: `${base}/skill.md`,
    agentCard: `${base}/.well-known/agent.json`,
    catalog: `${base}/api/catalog`,
    free: {
      check: `${base}/api/ui/analyze/{network}/{address}`,
      radarBatch: `${base}/api/radar/batch?network=solana`,
      leaderboard: `${base}/api/leaderboard`,
      stats: `${base}/api/stats`,
    },
    paid: {
      note: "x402 v2: the route answers 402 with the accepted USDC networks; pay and call again.",
      testnet: `${base}/api/risk/{network}/{address}`,
      solanaMainnet: `${base}/api/mainnet/solana/risk/{network}/{address}`,
      baseMainnet: `${base}/api/mainnet/base/risk/{network}/{address}`,
    },
    shortForm: "On api.* hosts the /api prefix is optional: /risk/solana/{mint} = /api/risk/solana/{mint}.",
    app: u.app || undefined,
    site: u.landing || undefined,
    contact: "use@longtokit.xyz",
    attribution: "Data provided by CoinGecko",
  });
}
