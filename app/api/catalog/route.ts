import { NextResponse, type NextRequest } from "next/server";
import { API_TIERS, CATALOG, PAYMENTS_ON, X402_NETWORK, USDC_BY_NETWORK, PAY_TO, paymentOptions, tierInfo, catalogFor, type ApiTier } from "@/lib/server/x402";
import { LIVE } from "@/lib/server/data";

export const dynamic = "force-dynamic";

/** Public view of a tier (never exposes secrets: only which env names are still missing). */
function tierView(t: ApiTier) {
  const i = tierInfo(t);
  return {
    id: i.id,
    label: i.label,
    mainnet: i.mainnet,
    status: i.status,
    basePath: i.basePath,
    facilitator: i.facilitator,
    missing: i.missing,
    paymentOptions: i.options.map((o) => ({ protocol: "x402", scheme: "exact", ...o, assetSymbol: "USDC" })),
    services: catalogFor(t).map(({ route: _r, ...s }) => s),
  };
}

/**
 * GET /api/catalog              → testnet catalog (back-compat) + all tiers
 * GET /api/catalog?tier=base-mainnet | solana-mainnet | testnet → that tier only
 */
export function GET(req: NextRequest) {
  const want = new URL(req.url).searchParams.get("tier") as ApiTier | null;
  if (want) {
    if (!API_TIERS.includes(want)) return NextResponse.json({ error: `tier must be one of ${API_TIERS.join(", ")}` }, { status: 400 });
    return NextResponse.json({ name: "LongToKit", tier: tierView(want), tokenNetworks: ["base", "solana", "eth", "arbitrum"] });
  }
  const options = paymentOptions();
  return NextResponse.json({
    name: "LongToKit",
    // back-compat: first EVM option, as before
    payments: PAY_TO ? { protocol: "x402", network: X402_NETWORK, asset: "USDC", usdc: USDC_BY_NETWORK[X402_NETWORK], payTo: PAY_TO } : PAYMENTS_ON ? { protocol: "x402", network: options[0].network, asset: "USDC", usdc: options[0].asset, payTo: options[0].payTo } : { protocol: "x402", mode: "disabled (dev)" },
    // every accepted way to pay on the testnet tier; the 402 challenge lists the same options
    paymentOptions: options.map((o) => ({ protocol: "x402", scheme: "exact", ...o, assetSymbol: "USDC" })),
    tokenNetworks: ["base", "solana", "eth", "arbitrum"],
    dataMode: LIVE ? "live CoinGecko" : "sample data (set COINGECKO_API_KEY for live)",
    services: CATALOG.map(({ route: _r, ...s }) => s),
    // the three API tiers (Testnet/Devnet, Base Mainnet, Solana Mainnet)
    tiers: API_TIERS.map(tierView),
  });
}
