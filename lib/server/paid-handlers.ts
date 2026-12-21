// Handlers behind the paid Agent API. Each one is mounted twice: on the testnet tier (/api/...) and on the
// mainnet tiers (/api/mainnet/{base|solana}/...). Same logic and same JSON; only the payment network differs.
import "server-only";
import type { NextRequest } from "next/server";
import { analyze, getSnapshot, readGuard, HttpError } from "@/lib/server/data";
import { json, params } from "@/lib/server/x402";
import { scoreRisk } from "@/core/risk";
import { track } from "@/lib/server/stats";
import { airdropPlan } from "@/lib/server/airdrop";
import { JUP_BASE, jupHeaders } from "@/lib/server/second-opinion";
import { isTokenAddress } from "@/core/networks";

export const riskHandler = json(async (req) => {
  const { network, address } = params(req);
  const snap = await getSnapshot(network, address);
  const risk = scoreRisk(snap);
  track(req, "paid_api", risk.verdict, {}, snap.address);
  return { token: snap.address, symbol: snap.symbol, source: snap.source, risk, snapshot: snap, onchainGuard: await readGuard(snap.address as `0x${string}`) };
});

export const sanityHandler = json(async (req) => {
  const { network, address } = params(req);
  const a = await analyze(network, address);
  return { token: a.snapshot.address, symbol: a.snapshot.symbol, source: a.snapshot.source, chainlinkEthUsd: a.chainlinkEthUsd, sanity: a.sanity };
});

export const airdropHandler = json(async (req) => {
  const { network, address } = params(req);
  const q = new URL(req.url).searchParams;
  return airdropPlan(network, address, Number(q.get("minUsd") ?? 100), Number(q.get("winners") ?? 5));
});

// ---- safe swap quote (Solana / Jupiter) ----
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

async function jup(path: string, init?: RequestInit) {
  const r = await fetch(`${JUP_BASE}${path}`, { ...init, headers: { accept: "application/json", "content-type": "application/json", ...jupHeaders(), ...(init?.headers ?? {}) }, cache: "no-store" });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    const hint = process.env.JUPITER_API_KEY ? "" : " (no JUPITER_API_KEY set: keyless Jupiter access is heavily rate limited, get a free key at portal.jup.ag)";
    throw new HttpError(502, `Jupiter ${r.status}: ${body.error ?? body.message ?? JSON.stringify(body).slice(0, 200)}${hint}`);
  }
  return body;
}

export const quoteHandler = json(async (req: NextRequest) => {
  const q = new URL(req.url).searchParams;
  const outputMint = (q.get("outputMint") ?? "").trim();
  const inputMint = (q.get("inputMint") ?? USDC).trim();
  const amount = (q.get("amount") ?? "").trim();
  const slippageBps = Math.min(Math.max(Number(q.get("slippageBps") ?? "50"), 1), 1000);
  const userPublicKey = (q.get("userPublicKey") ?? "").trim();
  if (!isTokenAddress("solana", outputMint) || !isTokenAddress("solana", inputMint)) throw new HttpError(400, "outputMint and inputMint must be Solana mints (base58).");
  if (!/^\d+$/.test(amount) || amount === "0") throw new HttpError(400, "amount must be a positive integer in the input token's smallest unit (e.g. 1000000 = 1 USDC).");
  if (userPublicKey && !isTokenAddress("solana", userPublicKey)) throw new HttpError(400, "userPublicKey must be a Solana address.");

  const a = await analyze("solana", outputMint);
  const verdict = { verdict: a.risk.verdict, score: a.risk.score, flags: a.risk.flagNames, symbol: a.snapshot.symbol, reportUrl: `/t/solana/${outputMint}` };
  track(req, "quote", a.risk.verdict, a.risk.verdict === "SAFE" ? { quote_ok: 1 } : { quote_denied: 1 }, outputMint);
  if (a.risk.verdict !== "SAFE") {
    return { allowed: false, ...verdict, reason: `LongToKit verdict is ${a.risk.verdict}: no quote is returned for this token.` };
  }

  const quote = await jup(`/swap/v1/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}&slippageBps=${slippageBps}&restrictIntermediateTokens=true`);
  let swapTransaction: string | undefined;
  if (userPublicKey) {
    const swap = await jup(`/swap/v1/swap`, { method: "POST", body: JSON.stringify({ quoteResponse: quote, userPublicKey, dynamicComputeUnitLimit: true, wrapAndUnwrapSol: true }) });
    swapTransaction = swap.swapTransaction;
  }
  return {
    allowed: true,
    ...verdict,
    quote: {
      inputMint,
      outputMint,
      inAmount: quote.inAmount,
      outAmount: quote.outAmount,
      minOutAmount: quote.otherAmountThreshold,
      priceImpactPct: quote.priceImpactPct,
      slippageBps: quote.slippageBps,
      route: (quote.routePlan ?? []).map((r: { swapInfo?: { label?: string } }) => r.swapInfo?.label).filter(Boolean),
    },
    swapTransaction,
    note: swapTransaction
      ? "Unsigned VersionedTransaction (base64). Deserialize, sign with YOUR wallet and send it yourself, before the blockhash expires (~60s). LongToKit never signs."
      : "Pass userPublicKey to also get an unsigned swap transaction for your wallet.",
  };
});
