// Symbols for token addresses read from the onchain oracle (the contract stores addresses only).
import { NextRequest } from "next/server";
import { getSnapshot } from "@/lib/server/data";
import { json } from "@/lib/server/x402";

export const dynamic = "force-dynamic";
export const GET = json(async (req: NextRequest) => {
  const u = new URL(req.url);
  const network = u.searchParams.get("network") ?? "base";
  const addrs = (u.searchParams.get("addresses") ?? "").split(",").filter((a) => /^0x[0-9a-fA-F]{40}$/.test(a)).slice(0, 20);
  const out: Record<string, { symbol: string; sample: boolean }> = {};
  await Promise.all(
    addrs.map(async (a) => {
      try {
        const s = await getSnapshot(network, a);
        out[a.toLowerCase()] = { symbol: s.symbol, sample: s.source.startsWith("sample") };
      } catch {
        out[a.toLowerCase()] = { symbol: `${a.slice(0, 6)}…`, sample: false };
      }
    }),
  );
  return out;
});
