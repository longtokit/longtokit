import { paid } from "@/lib/server/x402";
import { riskHandler } from "@/lib/server/paid-handlers";

export const dynamic = "force-dynamic";
export const GET = paid("longtail.risk", riskHandler);
