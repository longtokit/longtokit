/**
 * LongToKit: sign the one-time "Link Agent" token from app.chain.link/cre/agents.
 *
 *   npm run agent:link                  → show the agent address + check it owns the SVA(s)
 *   npm run agent:link -- link-token.json  → sign the token and print the "Agent Response"
 *
 * app.chain.link gives the token as EIP-712 typed data ("Chainlink CRE Organization Key Link",
 * primaryType OrganizationKeyLink). Save it to a file (or pipe it on stdin with "-") and pass the path.
 * A plain-text token is signed with EIP-191 personal_sign instead.
 *
 * The private key never leaves this machine and is never printed.
 * Key: CHAINLINK_AGENT_PRIVATE_KEY (falls back to AGENT_PRIVATE_KEY) from .env / .env.local.
 * SVAs to check: CHAINLINK_SVAS="base:0x...,polygon:0x..." (optional).
 */
import { existsSync, readFileSync } from "node:fs";
import { createPublicClient, http, isAddress, recoverTypedDataAddress, type Address, type Chain } from "viem";
import { base, polygon, arbitrum, mainnet, optimism } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";

for (const f of [".env", ".env.local"]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].replace(/\s+#.*$/, "").replace(/^["']|["']$/g, "");
  }
}

const CHAINS: Record<string, Chain> = { base, polygon, arbitrum, ethereum: mainnet, optimism };
const SVA_ABI = [{ type: "function", name: "owner", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] }] as const;

const keyName = process.env.CHAINLINK_AGENT_PRIVATE_KEY ? "CHAINLINK_AGENT_PRIVATE_KEY" : "AGENT_PRIVATE_KEY";
const raw = (process.env[keyName] ?? "").trim();
if (!raw) {
  console.error("✖ Set CHAINLINK_AGENT_PRIVATE_KEY in .env: the key of the agent address (the SVA owner), not the SVA itself.");
  process.exit(1);
}
const account = privateKeyToAccount((raw.startsWith("0x") ? raw : `0x${raw}`) as `0x${string}`);

async function checkSvas(): Promise<boolean> {
  const list = (process.env.CHAINLINK_SVAS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!list.length) {
    console.log("  (CHAINLINK_SVAS not set: skipping the onchain owner check)");
    return true;
  }
  let ok = true;
  for (const item of list) {
    const [name, addr] = item.split(":");
    const chain = CHAINS[name?.toLowerCase()];
    if (!chain || !isAddress(addr ?? "")) {
      console.log(`  ? ${item}: use <chain>:<address>, chain one of ${Object.keys(CHAINS).join("/")}`);
      continue;
    }
    try {
      const client = createPublicClient({ chain, transport: http() });
      const owner = (await client.readContract({ address: addr as Address, abi: SVA_ABI, functionName: "owner" })) as Address;
      const match = owner.toLowerCase() === account.address.toLowerCase();
      ok &&= match;
      console.log(`  ${match ? "✔" : "✖"} ${name} SVA ${addr} owner ${owner}${match ? "" : "  ← NOT this key"}`);
    } catch (e) {
      console.log(`  ? ${name} SVA ${addr}: could not read owner (${(e as Error).message.split("\n")[0]})`);
    }
  }
  return ok;
}

const arg = process.argv.slice(2).join(" ").trim();
const token = arg === "-" ? readFileSync(0, "utf8").trim() : arg && existsSync(arg) ? readFileSync(arg, "utf8").trim() : arg;
console.log(`\nLongToKit · Chainlink "Link Agent"\n  key from ${keyName}\n  Agent address: ${account.address}`);
const ok = await checkSvas();

if (!token) {
  console.log(`\nStep 1 on app.chain.link → Agent Address: ${account.address}`);
  console.log("Then press Generate token, save it as link-token.json and run:  npm run agent:link -- link-token.json\n");
  process.exit(ok ? 0 : 2);
}
if (!ok) {
  console.error("\n✖ This key does not own the SVA(s) above. Linking it would not put those wallets under your guardrails. Aborting.");
  process.exit(2);
}
type TypedToken = {
  domain: Record<string, unknown>;
  types: Record<string, { name: string; type: string }[]>;
  primaryType: string;
  message: Record<string, unknown>;
};
let typed: TypedToken | null = null;
try {
  const j = JSON.parse(token);
  if (j && j.types && j.primaryType && j.message) typed = j as TypedToken;
} catch {
  /* plain text token */
}

let signature: `0x${string}`;
if (typed) {
  const keyAddress = String(typed.message.keyAddress ?? "");
  if (keyAddress && keyAddress.toLowerCase() !== account.address.toLowerCase()) {
    console.error(`\n✖ Token is for ${keyAddress}, but this key is ${account.address}. Generate the token for the right address.`);
    process.exit(2);
  }
  const { EIP712Domain = [], ...types } = typed.types;
  // keep only the domain fields the token declares (it ships chainId:null, salt:"" etc. that are NOT part of the hash)
  const domain = Object.fromEntries(EIP712Domain.map((f) => [f.name, typed!.domain[f.name]]));
  // uint fields arrive as hex/decimal strings
  const fields = types[typed.primaryType] ?? [];
  const message = Object.fromEntries(
    Object.entries(typed.message).map(([k, v]) => {
      const t = fields.find((f) => f.name === k)?.type ?? "";
      return [k, /^u?int\d*$/.test(t) && typeof v === "string" ? BigInt(v) : v];
    }),
  );
  const exp = message.expiresAt;
  if (typeof exp === "bigint") {
    const left = Number(exp) - Math.floor(Date.now() / 1000);
    console.log(`  token expires ${new Date(Number(exp) * 1000).toLocaleString()} (${left > 0 ? `${Math.floor(left / 60)} min left` : "EXPIRED"})`);
    if (left <= 0) process.exit(2);
  }
  const args = { domain, types, primaryType: typed.primaryType, message } as Parameters<typeof account.signTypedData>[0];
  signature = await account.signTypedData(args);
  const back = await recoverTypedDataAddress({ ...(args as object), signature } as Parameters<typeof recoverTypedDataAddress>[0]);
  console.log(`  EIP-712 "${String(domain.name ?? "")}" · recovered ${back} ${back === account.address ? "✔" : "✖"}`);
} else {
  signature = await account.signMessage({ message: token });
}
console.log("\nPaste into 'Agent Response':\n");
console.log(signature);
console.log("\nIf the page rejects it, try this JSON instead:\n");
console.log(JSON.stringify({ address: account.address, signature }));
console.log("");
