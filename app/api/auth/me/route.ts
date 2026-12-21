import { NextRequest, NextResponse } from "next/server";
import { sessionAddress } from "@/lib/server/session";
import { STORE_KIND } from "@/lib/server/store";
import { TELEGRAM_ON } from "@/lib/server/telegram";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return NextResponse.json({ address: await sessionAddress(req), store: STORE_KIND, telegram: TELEGRAM_ON });
}
