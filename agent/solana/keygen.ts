/**
 * Create a NEW Solana wallet for the paying agent and store its secret in .env.local (never printed).
 *   npm run sol:keygen
 * Use it only for x402 fees: fund it with a few USDC, nothing else.
 */
import "./env";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { base58 } from "@scure/base";
import { createKeyPairSignerFromPrivateKeyBytes, getAddressEncoder } from "@solana/kit";

if (process.env.SOLANA_AGENT_PRIVATE_KEY) {
  const { createKeyPairSignerFromBytes } = await import("@solana/kit");
  const s = await createKeyPairSignerFromBytes(base58.decode(process.env.SOLANA_AGENT_PRIVATE_KEY));
  console.log(`\nA Solana agent wallet already exists (SOLANA_AGENT_PRIVATE_KEY): ${s.address}\nNothing changed.\n`);
  process.exit(0);
}
const seed = new Uint8Array(randomBytes(32));
const signer = await createKeyPairSignerFromPrivateKeyBytes(seed, true);
const secret = new Uint8Array(64);
secret.set(seed, 0);
secret.set(getAddressEncoder().encode(signer.address), 32); // 64-byte keypair, same format as solana-keygen / Phantom export

const file = ".env.local";
const prev = existsSync(file) ? readFileSync(file, "utf8") : "";
appendFileSync(file, `${prev && !prev.endsWith("\n") ? "\n" : ""}# Solana wallet that PAYS LongToKit x402 fees (created by npm run sol:keygen). Keep only a few USDC here.\nSOLANA_AGENT_PRIVATE_KEY=${base58.encode(secret)}\n`);
console.log(`
New Solana agent wallet: ${signer.address}
Secret saved to .env.local as SOLANA_AGENT_PRIVATE_KEY (not printed).

Devnet (free, for testing):
  1. USDC: https://faucet.circle.com → network "Solana Devnet" → paste ${signer.address}
  2. Then: npm run agent:sol
You do not need SOL: the facilitator pays the transaction fee.
`);
