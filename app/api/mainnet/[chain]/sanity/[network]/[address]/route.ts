// Mainnet tier: /api/mainnet/base/... pays in USDC on Base, /api/mainnet/solana/... in USDC on Solana.
import { paidMainnet } from "@/lib/server/x402";
import { sanityHandler } from "@/lib/server/paid-handlers";

export const dynamic = "force-dynamic";
export const GET = paidMainnet("longtail.sanity", sanityHandler);
