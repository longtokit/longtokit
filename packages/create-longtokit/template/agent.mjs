// Starter agent for Agent Arena: asks LongToKit for a safe swap quote before every buy.
// It only asks for quotes. It never signs or sends a swap. Change pick() and onSafe() to make it yours.
import { createLongToKitClient } from "@longtokit/sdk";

const ltk = await createLongToKitClient();
const maxCalls = Math.max(1, Number(process.env.MAX_CALLS ?? 5) || 5);
if (!ltk.payer) {
  console.error("No wallet: set SOLANA_AGENT_PRIVATE_KEY in agent.env. Free calls do not count in the Arena.");
  process.exit(1);
}
console.log(`team ${process.env.LONGTOKIT_CLIENT_ID} · ${ltk.tier} · wallet ${ltk.payer.address} · up to ${maxCalls} paid calls\n`);

// 1. Which tokens to look at: your own strategy goes here
const pick = async () => (await ltk.radar("solana", 100)).filter((r) => r.kind === "new");

// 2. What to do with a token that passed
const onSafe = (row, quote) => console.log(`BUY OK   ${row.symbol} ${row.address} → ${quote?.outAmount ?? "?"} raw units for 1 USDC`);

let paid = 0;
const rows = await pick().catch((e) => {
  console.error(`Cannot load new tokens: ${e.cause?.code ?? e.message}`);
  process.exit(1);
});
for (const row of rows.slice(0, maxCalls)) {
  try {
    const q = await ltk.safeSwapQuote({ outputMint: row.address, amount: 1_000_000 }); // quote for 1 USDC
    if (q.paid) paid++;
    if (q.allowed) onSafe(row, q.quote);
    else console.log(`BLOCKED  ${row.symbol} ${row.address} · ${q.verdict} ${(q.flags ?? []).join(", ")}`);
  } catch (e) {
    console.error(`ERROR    ${row.symbol} ${row.address} · ${e.message}`);
    if (/402|insufficient|simulat/i.test(e.message)) {
      console.error(`\nThe payment did not go through. Does ${ltk.payer.address} hold USDC on ${ltk.tier === "testnet" ? "Solana devnet (free: https://faucet.circle.com)" : "Solana mainnet"}?`);
      break;
    }
  }
}
console.log(`\n${paid} paid call(s) settled. See the board: https://app.longtokit.xyz/challenges/agent-arena`);
if (!paid) process.exitCode = 1;
