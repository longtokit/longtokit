// Check the Agent API mainnet setup from your machine: CDP API key, facilitator, receiving wallets.
// Never prints a secret: only formats, addresses and what the services answer.
// Usage: npm run check:mainnet
import { readFileSync, existsSync } from "node:fs";
import { getAddress } from "viem";
import { base58 } from "@scure/base";

const env = { ...process.env };
for (const f of [".env", ".env.local"].filter(existsSync))
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    let v = m[2];
    if (/^["']/.test(v)) v = v.replace(/^(["'])(.*)\1.*$/, "$2");
    else v = v.replace(/\s+#.*$/, "");
    if (v) env[m[1]] = v; // .env.local wins (read last)
  }

const ok = (m) => console.log(`  ✔ ${m}`);
const bad = (m) => (console.log(`  ✖ ${m}`), (process.exitCode = 1));
const warn = (m) => console.log(`  ! ${m}`);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USDC_SOL = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

// ---------- 1. CDP API key format ----------
console.log("\n1) CDP API key (Secret API key from portal.cdp.coinbase.com → API Keys)");
const id = env.CDP_API_KEY_ID ?? "";
const secret = (env.CDP_API_KEY_SECRET ?? "").replace(/\\n/g, "\n").trim();
let keyOk = true;
if (!id) (bad("CDP_API_KEY_ID is empty"), (keyOk = false));
else if (UUID.test(id) || /^organizations\/[^/]+\/apiKeys\/[^/]+$/.test(id)) ok(`CDP_API_KEY_ID format OK (${UUID.test(id) ? "UUID" : "organizations/…/apiKeys/…"})`);
else {
  keyOk = false;
  bad(`CDP_API_KEY_ID has the wrong format (${id.length} chars, expected a UUID like 1a2b3c4d-…).`);
  if (/^[A-Za-z0-9_-]{20,40}$/.test(id)) warn("It looks like a *Client API key* (used in RPC URLs). The facilitator needs a *Secret API key*.");
}
if (!secret) (bad("CDP_API_KEY_SECRET is empty"), (keyOk = false));
else if (secret.includes("BEGIN EC PRIVATE KEY")) ok("CDP_API_KEY_SECRET is an EC PEM key (ES256)");
else {
  let n = -1;
  try {
    n = Buffer.from(secret, "base64").length;
  } catch {}
  if (n === 64 && /^[A-Za-z0-9+/=]+$/.test(secret)) ok("CDP_API_KEY_SECRET is a base64 Ed25519 key (64 bytes)");
  else {
    keyOk = false;
    bad(`CDP_API_KEY_SECRET has the wrong format (${secret.length} chars).`);
    if (UUID.test(secret)) warn("It is a UUID: that is the API key ID (or a project ID), not the secret. The secret is a long base64 string (~88 chars) shown once when the key is created.");
  }
}

// ---------- 2. Facilitator ----------
console.log("\n2) Facilitator");
const facUrl = (env.X402_MAINNET_FACILITATOR || env.X402_CDP_FACILITATOR_URL || "https://api.cdp.coinbase.com/platform/v2/x402").replace(/\/$/, "");
let networks = [];
if (env.X402_MAINNET_FACILITATOR) warn(`Using custom facilitator ${facUrl} (CDP key not used)`);
if (keyOk || env.X402_MAINNET_FACILITATOR) {
  try {
    const u = new URL(facUrl);
    const headers = { accept: "application/json" };
    if (!env.X402_MAINNET_FACILITATOR) {
      const { generateJwt } = await import("@coinbase/cdp-sdk/auth");
      const jwt = await generateJwt({ apiKeyId: id, apiKeySecret: secret, requestMethod: "GET", requestHost: u.host, requestPath: `${u.pathname}/supported`, expiresIn: 120 });
      headers.authorization = `Bearer ${jwt}`;
      ok("JWT signed with your key");
    } else if (env.X402_MAINNET_FACILITATOR_TOKEN) headers.authorization = `Bearer ${env.X402_MAINNET_FACILITATOR_TOKEN}`;
    const r = await fetch(`${facUrl}/supported`, { headers, signal: AbortSignal.timeout(12000) });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) bad(`GET /supported → HTTP ${r.status} ${JSON.stringify(body).slice(0, 200)}${r.status === 401 ? " (key ID/secret pair rejected: check both, and that the key is not restricted by IP)" : ""}`);
    else {
      networks = [...new Set((body.kinds ?? []).map((k) => k.network))];
      ok(`Facilitator answers. Networks: ${networks.join(", ") || "(none)"}`);
      for (const [n, label] of [["eip155:8453", "Base mainnet"], ["solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp", "Solana mainnet"]])
        networks.includes(n) ? ok(`${label} supported`) : bad(`${label} NOT supported by this facilitator`);
    }
  } catch (e) {
    bad(`Cannot reach the facilitator: ${e.message}`);
  }
} else warn("Skipped: fix the key format first.");

// ---------- 3. Receiving wallets ----------
console.log("\n3) Receiving wallets");
const MAIN = (env.MAIN_WALLETS ?? "0xE56C933BEbD453e9623528Dd31357aA16dC55717").toLowerCase().split(",");
const basePay = env.X402_BASE_MAINNET_PAY_TO;
if (!basePay) warn("X402_BASE_MAINNET_PAY_TO not set (Base Mainnet tier stays off)");
else
  try {
    const a = getAddress(basePay);
    ok(`Base payTo ${a}${a === basePay ? "" : " (fixed checksum)"}`);
    if (MAIN.includes(a.toLowerCase())) warn("This is your main wallet. Fine for receiving, but keep its key off every server.");
    const rpc = env.BASE_RPC_URL || "https://mainnet.base.org";
    const data = "0x70a08231" + a.slice(2).toLowerCase().padStart(64, "0");
    const r = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: USDC_BASE, data }, "latest"] }), signal: AbortSignal.timeout(10000) }).then((x) => x.json());
    if (r.result) ok(`USDC balance on Base: ${(Number(BigInt(r.result)) / 1e6).toFixed(2)} (any balance is fine, EVM wallets need no setup)`);
  } catch (e) {
    bad(`Base payTo invalid or RPC unreachable: ${e.message}`);
  }
const solPay = env.X402_SOLANA_MAINNET_PAY_TO;
if (!solPay) warn("X402_SOLANA_MAINNET_PAY_TO not set (Solana Mainnet tier stays off)");
else
  try {
    if (base58.decode(solPay).length !== 32) throw new Error("not a 32-byte address");
    ok(`Solana payTo ${solPay}`);
    if (solPay === env.X402_SOLANA_PAY_TO) warn("Same wallet as the devnet tier. OK, but a separate mainnet wallet is easier to audit.");
    const rpc = env.SOLANA_RPC_URL || (env.HELIUS_API_KEY ? `https://mainnet.helius-rpc.com/?api-key=${env.HELIUS_API_KEY}` : "https://api.mainnet-beta.solana.com");
    const r = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenAccountsByOwner", params: [solPay, { mint: USDC_SOL }, { encoding: "jsonParsed" }] }), signal: AbortSignal.timeout(10000) }).then((x) => x.json());
    const accs = r.result?.value ?? [];
    if (r.error) warn(`RPC: ${r.error.message}`);
    else if (accs.length) ok(`USDC token account exists (balance ${accs[0].account.data.parsed.info.tokenAmount.uiAmountString} USDC): ready to receive`);
    else bad("This wallet has NO USDC token account yet: send it any small amount of USDC once (e.g. 0.1) so payments can settle.");
  } catch (e) {
    bad(`Solana payTo invalid or RPC unreachable: ${e.message}`);
  }

console.log(process.exitCode ? "\n✖ Fix the items above, then run again.\n" : "\n✔ Mainnet payment setup looks good. Start the app and open /marketplace?tier=solana-mainnet.\n");
