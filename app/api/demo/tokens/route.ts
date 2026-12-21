// Candidate tokens for agents: live presets + trending on Base when COINGECKO_API_KEY is set, else the synthetic samples.
import { tokenLists } from "@/lib/server/data";
import { json } from "@/lib/server/x402";

export const dynamic = "force-dynamic";
export const GET = json(async () => {
  const l = await tokenLists("base");
  if (!l.live) return l.samples;
  return [...l.presets, ...l.trending.slice(0, 3).map((t) => ({ network: t.network, address: t.address, symbol: t.symbol }))];
});
