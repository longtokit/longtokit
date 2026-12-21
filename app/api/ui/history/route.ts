// Risk/price history of one token, read from LongToOracle's TokenUpdated events (last ~7 days on Sepolia).
import { NextRequest } from "next/server";
import { parseAbiItem, type Address } from "viem";
import { rpc, HttpError } from "@/lib/server/data";
import { json } from "@/lib/server/x402";
import RAW_PUBLIC from "@/lib/deployment.json";
import { normalizeDeployment } from "@/lib/chain";

const PUBLIC_DEPLOYMENT = normalizeDeployment(RAW_PUBLIC as unknown);

export const dynamic = "force-dynamic";
const EVENT = parseAbiItem("event TokenUpdated(address indexed token, uint256 priceUsdE8, uint16 riskScore, uint32 riskFlags, uint64 observedAt)");
const CHUNK = 10_000n;
const SPAN = 50_000n; // ~7 days of Sepolia blocks
const cache = new Map<string, { at: number; data: unknown }>();
const isAddr = (a: string | null): a is Address => !!a && /^0x[0-9a-fA-F]{40}$/.test(a);

export const GET = json(async (req: NextRequest) => {
  const q = new URL(req.url).searchParams;
  const token = q.get("token");
  const oracle = q.get("oracle") ?? (PUBLIC_DEPLOYMENT as { LongToOracle?: string } | null)?.LongToOracle ?? null;
  if (!isAddr(token) || !isAddr(oracle)) throw new HttpError(400, "token and oracle addresses required");
  const key = `${oracle}:${token}`.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.data;

  const latest = await rpc.getBlockNumber();
  const from = latest > SPAN ? latest - SPAN : 0n;
  const ranges: [bigint, bigint][] = [];
  for (let b = from; b <= latest; b += CHUNK) ranges.push([b, b + CHUNK - 1n > latest ? latest : b + CHUNK - 1n]);
  const chunks = await Promise.all(
    ranges.map(([a, b]) => rpc.getLogs({ address: oracle, event: EVENT, args: { token }, fromBlock: a, toBlock: b }).catch(() => [])),
  );
  const points = chunks
    .flat()
    .map((l) => ({
      t: Number(l.args.observedAt),
      price: Number(l.args.priceUsdE8) / 1e8,
      risk: Number(l.args.riskScore),
      flags: Number(l.args.riskFlags),
      tx: l.transactionHash,
    }))
    .sort((a, b) => a.t - b.t);
  const data = { token, oracle, points };
  cache.set(key, { at: Date.now(), data });
  return data;
});
