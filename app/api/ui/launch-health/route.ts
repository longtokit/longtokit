import { NextRequest } from "next/server";
import { launchHealth } from "@/lib/server/data";
import { json } from "@/lib/server/x402";

export const dynamic = "force-dynamic";
export const GET = json(async (req: NextRequest) => launchHealth(new URL(req.url).searchParams.get("network") ?? "solana"));
