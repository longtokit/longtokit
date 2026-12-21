// Agent card: lets other agents discover LongToKit (skills, endpoints, payments).
import { NextResponse, type NextRequest } from "next/server";
import { API_TIERS, CATALOG, catalogFor, paymentOptions, tierInfo } from "@/lib/server/x402";
import { urls } from "@/lib/hosts";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  // endpoints on the API host when one is set (api.longtokit.xyz), else on this host
  const origin = urls().api || new URL(req.url).origin;
  const site = urls().landing || origin;
  return NextResponse.json(
    {
      name: "LongToKit",
      description: "Rug / honeypot risk checks for Solana and Base tokens, built for AI agents. Call before any buy, swap or approve. Pay per call with USDC via x402 (Solana or EVM).",
      url: site,
      version: "0.3.0",
      provider: { organization: "LongToKit", url: site, email: "use@longtokit.xyz" },
      documentationUrl: `${origin}/skill.md`,
      capabilities: { streaming: false, pushNotifications: false },
      defaultInputModes: ["application/json"],
      defaultOutputModes: ["application/json"],
      authentication: { schemes: ["x402"], note: "No account or API key. Paid routes answer 402 with the accepted USDC networks; a free rate-limited trial route exists." },
      skills: [
        { id: "check_token", name: "Check a token for rug risk", description: "SAFE / CAUTION / BLOCK verdict with flags for one token.", tags: ["solana", "base", "risk", "rug", "honeypot"], endpoint: `GET ${origin}/api/risk/{network}/{address}`, price: "0.01 USDC" },
        { id: "rug_radar", name: "Rug Radar", description: "The published batch: 100 new and trending tokens per network (Solana, Base), re-scored every 4 hours.", tags: ["solana", "base", "discovery"], endpoint: `GET ${origin}/api/radar/batch?network=solana`, price: "free" },
        { id: "sanity", name: "Price sanity check", description: "CoinGecko price vs Chainlink ETH/USD feed for ETH-paired pools.", tags: ["chainlink", "price"], endpoint: `GET ${origin}/api/sanity/{network}/{address}`, price: "0.005 USDC" },
      ],
      payments: { protocol: "x402", version: 2, options: paymentOptions() },
      services: CATALOG.map(({ route: _r, ...s }) => s),
      // same services on three payment tiers; mainnet tiers settle real USDC
      tiers: API_TIERS.map((t) => {
        const i = tierInfo(t);
        return { id: t, label: i.label, status: i.status, basePath: `${origin}${i.basePath}`, payments: i.options, services: catalogFor(t).map((s) => ({ id: s.id, endpoint: s.endpoint, price: s.price })) };
      }),
      mcp: { package: "longtokit-mcp", tools: ["check_token", "check_tokens", "rug_radar", "safe_swap_quote", "payment_info", "duel_pool", "duel_pick"] },
    },
    { headers: { "cache-control": "public, max-age=300", "access-control-allow-origin": "*" } },
  );
}
