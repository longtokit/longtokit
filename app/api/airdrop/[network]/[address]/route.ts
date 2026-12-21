import { paid } from "@/lib/server/x402";
import { airdropHandler } from "@/lib/server/paid-handlers";

export const dynamic = "force-dynamic";
export const GET = paid("longtail.airdrop", airdropHandler);
