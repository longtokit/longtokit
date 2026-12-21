// Local-only: after deploying from the Setup page, save the addresses into lib/deployment.json so the
// public build (Vercel) ships with the same contracts for every visitor. Disabled in production.
import { NextRequest, NextResponse } from "next/server";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { normalizeDeployment } from "@/lib/chain";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "disabled in production" }, { status: 403 });
  const host = req.headers.get("host") ?? "";
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return NextResponse.json({ error: "localhost only" }, { status: 403 });
  const body = normalizeDeployment(await req.json());
  if (!body?.LongToOracle || !body?.RugGuard) return NextResponse.json({ error: "not a deployment" }, { status: 400 });
  await writeFile(join(process.cwd(), "lib", "deployment.json"), JSON.stringify(body, null, 2) + "\n");
  return NextResponse.json({ saved: "lib/deployment.json" });
}
