import { feedHealth } from "@/lib/server/data";
import { json } from "@/lib/server/x402";
export const dynamic = "force-dynamic";
export const GET = json(() => feedHealth());
