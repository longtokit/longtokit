/**
 * Demo AI-agent loop for LongToKit.
 *   1. discovers paid services from /api/catalog (#2)
 *   2. for each candidate token: pays for risk (#3) + sanity (#6) checks via x402
 *   3. decides BUY / SKIP (onchain, the same decision is enforced by RugGuard.guardedCall)
 *   4. builds a VRF airdrop round for the token it trusts (#8)
 *
 *   npm run agent                       # dev mode (server without X402_PAY_TO)
 *   AGENT_PRIVATE_KEY=0x... npm run agent  # pays USDC via x402 (Ethereum Sepolia by default)
 */
import { existsSync, readFileSync } from "node:fs";
import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm";
import { privateKeyToAccount } from "viem/accounts";
import { createPublicClient, formatUnits, http, parseAbi } from "viem";
import { baseSepolia, sepolia } from "viem/chains";

/** tsx does not read .env files: load .env then .env.local (inline "# comments" allowed), without overriding real env vars. */
for (const file of [".env", ".env.local"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!m || process.env[m[1]]) continue;
    let v = m[2].trim();
    if (/^["']/.test(v)) v = v.slice(1, v.indexOf(v[0], 1));
    else v = v.split(/\s+#/)[0].replace(/^#.*/, "").trim();
    if (v) process.env[m[1]] = v;
  }
}

const API = process.env.LONGTAIL_API ?? "http://localhost:3000";
const rawPk = (process.env.AGENT_PRIVATE_KEY ?? "").trim();
const PK = rawPk ? ((rawPk.startsWith("0x") ? rawPk : `0x${rawPk}`) as `0x${string}`) : undefined;
const account = PK ? privateKeyToAccount(PK) : undefined;
const NETS: Record<string, { chain: typeof sepolia | typeof baseSepolia; name: string; explorer: string }> = {
  "eip155:11155111": { chain: sepolia, name: "Ethereum Sepolia", explorer: "https://sepolia.etherscan.io/tx/" },
  "eip155:84532": { chain: baseSepolia, name: "Base Sepolia", explorer: "https://sepolia.basescan.org/tx/" },
};
let explorer = "";

const pay: typeof fetch = account
  ? wrapFetchWithPaymentFromConfig(fetch, { schemes: [{ network: "eip155:*", client: new ExactEvmScheme(account) }] })
  : fetch;

let spent = 0;
async function call<T>(path: string, price?: string): Promise<T> {
  let res = await pay(`${API}${path}`);
  // a settlement can collide with the previous one still landing onchain: wait and retry once with a fresh signature
  if (res.status === 402 && account) {
    await new Promise((r) => setTimeout(r, 2500));
    res = await pay(`${API}${path}`);
  }
  if (res.status === 402) {
    if (!account) throw new Error(`402 Payment Required for ${path}: set AGENT_PRIVATE_KEY in .env`);
    const dec = (h: string | null) => {
      try {
        return h ? JSON.parse(Buffer.from(h, "base64").toString()) : null;
      } catch {
        return h;
      }
    };
    const required = dec(res.headers.get("PAYMENT-REQUIRED"));
    const settle = dec(res.headers.get("PAYMENT-RESPONSE"));
    const body = await res.text().catch(() => "");
    const reason = settle?.errorReason ?? required?.error ?? settle?.error ?? (body.slice(0, 300) || "unknown");
    throw new Error(`402 for ${path}: the server rejected the payment. Reason: ${reason}${settle?.transaction ? ` (tx ${settle.transaction})` : ""}`);
  }
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  const receipt = res.headers.get("PAYMENT-RESPONSE") ?? res.headers.get("X-PAYMENT-RESPONSE");
  if (receipt) {
    try {
      const r = JSON.parse(Buffer.from(receipt, "base64").toString());
      if (price) spent += Number(price.replace("$", ""));
      console.log(`     💸 paid ${price ?? ""} · ${explorer}${r.transaction ?? "?"}`);
    } catch {
      /* non-JSON receipt */
    }
  }
  return res.json() as Promise<T>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

async function main() {
  const catalog = await call<Any>("/api/catalog");
  console.log(`\n🛰  ${catalog.name} — ${catalog.services.length} services, payments: ${JSON.stringify(catalog.payments)}`);
  for (const s of catalog.services) console.log(`   • ${s.id.padEnd(17)} ${s.price.padEnd(7)} ${s.endpoint}`);
  const price = (id: string) => catalog.services.find((s: Any) => s.id === id)?.price as string | undefined;
  const net = NETS[catalog.payments?.network] ?? NETS["eip155:11155111"];
  explorer = net.explorer;
  if (account) {
    const rpc = net.chain.id === sepolia.id ? process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com" : undefined;
    const bal = await createPublicClient({ chain: net.chain, transport: http(rpc) })
      .readContract({ address: catalog.payments?.usdc ?? "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238", abi: parseAbi(["function balanceOf(address) view returns (uint256)"]), functionName: "balanceOf", args: [account.address] })
      .catch(() => null);
    console.log(`\n👛 Agent wallet ${account.address} · ${bal === null ? "?" : formatUnits(bal, 6)} USDC on ${net.name}`);
  } else if (catalog.payments?.payTo) {
    console.log("\n⚠️  Payments are on but AGENT_PRIVATE_KEY is not set: paid calls will return 402.");
  }

  const targets: Any[] = process.argv[2]
    ? [{ network: process.argv[2].split(":")[0], address: process.argv[2].split(":")[1], symbol: "?" }]
    : await call("/api/demo/tokens");

  let trusted: Any = null;
  console.log("\n🤖 Agent evaluating candidates…");
  for (const t of targets) {
    console.log(`\n  ▸ ${t.symbol ?? t.address.slice(0, 10)}`);
    // sequential: one payment at a time from the same wallet
    const risk = await call<Any>(`/api/risk/${t.network}/${t.address}`, price("longtail.risk"));
    const sanity = await call<Any>(`/api/sanity/${t.network}/${t.address}`, price("longtail.sanity"));
    const r = risk.risk;
    const s = sanity.sanity;
    const buy = r.verdict === "SAFE" && s.ok;
    console.log(
      `  ${risk.symbol.padEnd(8)} risk ${String(r.score).padStart(3)}/100 ${r.verdict.padEnd(7)} flags=[${r.flagNames.join(", ")}]` +
        `\n           price $${Number(s.reportedUsd).toPrecision(4)} vs pool×Chainlink $${Number(s.impliedUsd).toPrecision(4)} -> deviation ${s.deviationBps} bps ${s.ok ? "✅" : "⚠️"}` +
        `\n           decision: ${buy ? "✅ BUY (route via RugGuard.guardedCall)" : "⛔ SKIP"}`,
    );
    if (buy && !trusted) trusted = t;
  }

  if (trusted) {
    const drop = await call<Any>(`/api/airdrop/${trusted.network}/${trusted.address}?minUsd=100&winners=5`, price("longtail.airdrop"));
    console.log(`\n🎲 Airdrop round for ${trusted.symbol}: ${drop.eligible.length} eligible buyers, ${drop.numWinners} winners`);
    console.log(`   datasetHash ${drop.datasetHash}`);
    console.log(`   -> FairAirdrop.createRound calldata ready (${drop.createRoundCalldata.length / 2 - 1} bytes); Chainlink VRF draws winners onchain.`);
  }
  if (spent) console.log(`\n💰 Total paid this run: $${spent.toFixed(3)} USDC via x402`);
}

main().catch((e) => {
  console.error("Agent error:", e.message);
  process.exit(1);
});
