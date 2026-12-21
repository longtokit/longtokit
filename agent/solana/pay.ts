/**
 * Pay LongToKit's x402 API with USDC on Solana and get a token's rug-risk verdict.
 *
 *   npm run agent:sol                                   # BONK on Solana
 *   npm run agent:sol -- <mint>                         # any Solana mint
 *   npm run agent:sol -- base:0x940181a94a35a4569e4529a3cdfb74e38fd98631   # Base token, still paid on Solana
 *
 *   LONGTOKIT_TIER=solana-mainnet npm run agent:sol -- <mint>   # real USDC on Solana mainnet (/api/mainnet/solana/...)
 *
 * Env: SOLANA_AGENT_PRIVATE_KEY (base58 64-byte keypair, see npm run sol:keygen), LONGTAIL_API, MAX_USDC_PER_CALL (default 0.05)
 */
import "./env";
import { base58 } from "@scure/base";
import { createKeyPairSignerFromBytes } from "@solana/kit";
import { decodePaymentResponseHeader, wrapFetchWithPayment, x402Client, type PaymentRequirements } from "@x402/fetch";
import { registerExactSvmScheme } from "@x402/svm/exact/client";
import { cluster, RPC_BY_NETWORK, USDC_BY_NETWORK } from "./env";

const API = process.env.LONGTOKIT_API ?? process.env.LONGTAIL_API ?? "http://localhost:3000";
const TIER = process.env.LONGTOKIT_TIER === "solana-mainnet" ? "solana-mainnet" : "testnet";
const PREFIX = TIER === "solana-mainnet" ? "/api/mainnet/solana" : "/api";
const MAX = Number(process.env.MAX_USDC_PER_CALL ?? "0.05");
const arg = process.argv[2] ?? "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const [network, token] = arg.includes(":") ? arg.split(":") : ["solana", arg];

const secret = (process.env.SOLANA_AGENT_PRIVATE_KEY ?? "").trim();
if (!secret) {
  console.error("✖ SOLANA_AGENT_PRIVATE_KEY is not set. Run: npm run sol:keygen");
  process.exit(1);
}
const signer = await createKeyPairSignerFromBytes(base58.decode(secret));

// 1. what does the API accept?
const catalog = await fetch(TIER === "testnet" ? `${API}/api/catalog` : `${API}/api/catalog?tier=${TIER}`)
  .then((r) => r.json())
  .catch((e) => {
    const code = (e as { cause?: { code?: string } }).cause?.code ?? (e as Error).message;
    console.error(`\n✖ Cannot reach the LongToKit server at ${API} (${code}).`);
    console.error("  Start it first in another terminal:  npm run dev");
    console.error("  Or point to a deployed server:       LONGTAIL_API=https://your-domain npm run agent:sol");
    process.exit(1);
  });
const sol = (catalog.tier?.paymentOptions ?? catalog.paymentOptions ?? []).find((o: { family: string }) => o.family === "solana");
console.log(`\nLongToKit API ${API}  ·  tier: ${TIER}`);
console.log(`Payer (Solana): ${signer.address}`);
if (!sol) {
  console.error(
    TIER === "testnet"
      ? "✖ This server does not accept Solana payments. Set X402_SOLANA_PAY_TO on the server (see docs/solana)."
      : `✖ Solana Mainnet API is not configured on this server (missing: ${(catalog.tier?.missing ?? []).join(", ")}). See docs/agent-api.`,
  );
  process.exit(1);
}
console.log(`Pays: USDC on ${sol.label} (${sol.network}) → ${sol.payTo}`);
console.log(`Your USDC: ${await usdcBalance(sol.network, signer.address)}`);

// 2. x402 client: Solana only, refuse anything above MAX USDC per call
const capPolicy = (_v: number, reqs: PaymentRequirements[]) =>
  reqs.filter((r) => {
    const amount = Number((r as { amount?: string; maxAmountRequired?: string }).amount ?? (r as { maxAmountRequired?: string }).maxAmountRequired ?? "0") / 1e6;
    return r.network.startsWith("solana:") && amount <= MAX;
  });
const client = new x402Client();
registerExactSvmScheme(client, { signer, rpcUrl: RPC_BY_NETWORK[sol.network], policies: [capPolicy] });
const pay = wrapFetchWithPayment(fetch, client);

// 3. call the paid endpoint
const t0 = Date.now();
let res: Response;
try {
  // LONGTOKIT_CLIENT_ID=arena-… credits this call to an Agent Arena team (/challenges/agent-arena)
  const cid = (process.env.LONGTOKIT_CLIENT_ID ?? "").trim();
  res = await pay(`${API}${PREFIX}/risk/${network}/${token}`, cid ? { headers: { "x-longtokit-client": "sdk", "x-longtokit-client-id": cid } } : undefined);
} catch (e) {
  const msg = (e as Error).message;
  console.error(`\n✖ Payment not sent: ${msg}`);
  console.error(`  Check: the price is within MAX_USDC_PER_CALL=${MAX}, the wallet holds USDC on ${sol.label}, and the RPC is reachable.`);
  process.exit(1);
}
const body = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error(`✖ HTTP ${res.status}: ${body.error ?? JSON.stringify(body).slice(0, 300)}`);
  const pr = res.headers.get("payment-required");
  if (pr) console.error("  402 reason:", JSON.parse(Buffer.from(pr, "base64").toString()).error);
  process.exit(1);
}
const receipt = res.headers.get("payment-response");
const r = body.risk ?? body;
console.log(`\n${body.snapshot?.symbol ?? token} on ${network}: ${r.verdict} · risk ${r.score}/100 · ${(r.flagNames ?? []).join(", ") || "no flags"}  (${Date.now() - t0} ms)`);
if (receipt) {
  const p = decodePaymentResponseHeader(receipt) as { success?: boolean; transaction?: string; network?: string };
  console.log(`Paid: ${p.success ? "✔" : "✖"} tx ${p.transaction}`);
  if (p.transaction) console.log(`      https://solscan.io/tx/${p.transaction}${cluster(sol.network)}`);
} else {
  console.log("(no payment receipt: the server is in free dev mode)");
}
console.log(`Your USDC now: ${await usdcBalance(sol.network, signer.address)}\n`);

async function usdcBalance(net: string, owner: string): Promise<string> {
  try {
    const r = await fetch(RPC_BY_NETWORK[net], {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenAccountsByOwner", params: [owner, { mint: USDC_BY_NETWORK[net] }, { encoding: "jsonParsed" }] }),
    }).then((x) => x.json());
    const sum = (r.result?.value ?? []).reduce((s: number, a: { account: { data: { parsed: { info: { tokenAmount: { uiAmount: number } } } } } }) => s + (a.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0);
    return `${sum.toFixed(4)} USDC`;
  } catch {
    return "? (RPC unreachable)";
  }
}
