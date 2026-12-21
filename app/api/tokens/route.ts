import { NextRequest } from "next/server";
import { tokenLists } from "@/lib/server/data";
import { json } from "@/lib/server/x402";

export const dynamic = "force-dynamic";
export const GET = json(async (req: NextRequest) => tokenLists(new URL(req.url).searchParams.get("network") ?? "base"));
