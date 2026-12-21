/**
 * Pay LongToKit's Base Mainnet API with real USDC on Base (x402, EIP-3009: no ETH needed, the facilitator pays gas).
 *
 *   npm run agent:base                                       # AERO on Base
 *   npm run agent:base -- <address>                          # any Base token
 *   npm run agent:base -- solana:<mint>                      # a Solana token, paid on Base
 *
 * Env: EVM_AGENT_PRIVATE_KEY (a NEW wallet holding a few USDC on Base: never your main wallet),
 *      LONGTOKIT_API (default http://localhost:3000), MAX_USDC_PER_CALL (default 0.05)
 */
import "../solana/env";
import { createLongToKitClient } from "../../sdk/longtokit-client";

const arg = process.argv[2] ?? "0x940181a94a35a4569e4529a3cdfb74e38fd98631";
const [network, token] = arg.includes(":") ? arg.split(":") : ["base", arg];
if (!process.env.EVM_AGENT_PRIVATE_KEY) {
  console.error("✖ EVM_AGENT_PRIVATE_KEY is not set. Use a fresh wallet with a few USDC on Base (see docs/agent-api/03).");
  process.exit(1);
}
const ltk = await createLongToKitClient({ tier: "base-mainnet", client: "sdk" });
const cat = await ltk.catalog().catch((e: Error) => {
  console.error(`✖ Cannot reach ${ltk.api}: ${e.message}`);
  process.exit(1);
});
const t = cat.tier;
console.log(`\nLongToKit API ${ltk.api}  ·  tier: ${t?.label ?? "base-mainnet"} (${t?.status})`);
console.log(`Payer (Base): ${ltk.payer?.address}`);
if (t?.status !== "live") {
  console.error(`✖ Base Mainnet API is not configured on this server (missing: ${(t?.missing ?? []).join(", ")}).`);
  process.exit(1);
}
const opt = t.paymentOptions[0];
console.log(`Pays: USDC on ${opt.label} (${opt.network}) → ${opt.payTo}`);
const t0 = Date.now();
try {
  const r = await ltk.checkToken(network, token);
  console.log(`\n${r.symbol} on ${network}: ${r.verdict} · risk ${r.score}/100 · ${r.flags.join(", ") || "no flags"}  (${Date.now() - t0} ms)`);
  if (r.paid?.transaction) console.log(`Paid: https://basescan.org/tx/${r.paid.transaction}`);
  console.log(`Report: ${r.reportUrl}`);
} catch (e) {
  console.error(`✖ ${(e as Error).message}`);
  process.exit(1);
}
