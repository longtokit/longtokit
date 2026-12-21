// Status of the LongToKit agent on Chainlink for Agents: link, guardrails, SVAs (+ onchain owner check), token policy.
// Live when CHAINLINK_AGENT_PRIVATE_KEY is set on THIS server (local only, never on Vercel); otherwise the last snapshot.
import { NextResponse } from "next/server";
import { createPublicClient, erc20Abi, http, type Address, type Chain } from "viem";
import { arbitrum, base, mainnet, polygon } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import snapshot from "@/agent/chainlink/agent-snapshot.json";
import policy from "@/agent/chainlink/token-policy.json";

export const dynamic = "force-dynamic";

type Guardrails = typeof snapshot.guardrails;
type WalletRow = { wallet_address: string; chain_selector: string; created_at: string };

const CHAINS: Record<string, { name: string; chain: Chain; explorer: string }> = {
  "15971525489660198786": { name: "Base", chain: base, explorer: "https://basescan.org/address/" },
  "4051577828743386545": { name: "Polygon", chain: polygon, explorer: "https://polygonscan.com/address/" },
  "5009297550715157269": { name: "Ethereum", chain: mainnet, explorer: "https://etherscan.io/address/" },
  "4949039107694359620": { name: "Arbitrum", chain: arbitrum, explorer: "https://arbiscan.io/address/" },
};
const OWNER_ABI = [{ type: "function", name: "owner", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] }] as const;
const usdcOf = (selector: string) => policy.supportedTokens.find((t) => t.chainSelector === selector && t.symbol === "USDC")?.address as Address | undefined;

const withTimeout = <T,>(p: Promise<T>, ms = 7000) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

async function live(): Promise<{ guardrails: Guardrails; wallets: WalletRow[] } | { error: string } | null> {
  const raw = (process.env.CHAINLINK_AGENT_PRIVATE_KEY ?? "").trim();
  if (!raw) return null;
  try {
    const acc = privateKeyToAccount((raw.startsWith("0x") ? raw : `0x${raw}`) as `0x${string}`);
    const get = async (path: string) => {
      const ts = Math.floor(Date.now() / 1000).toString();
      const sig = await acc.signMessage({ message: `GET ${path}\n${ts}` });
      const r = await withTimeout(fetch(`https://agents.chain.link${path}`, { headers: { "X-Agent-Address": acc.address, "X-Agent-Signature": sig, "X-Agent-Timestamp": ts }, cache: "no-store" }));
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error?.code ?? `HTTP ${r.status}`);
      return j;
    };
    const [guardrails, wallets] = await Promise.all([get("/v1/guardrails/me"), get("/v1/wallets")]);
    return { guardrails, wallets: wallets.wallets ?? [] };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

let cache: { at: number; body: unknown } | null = null;

export async function GET() {
  if (cache && Date.now() - cache.at < 60_000) return NextResponse.json(cache.body);
  const l = await live();
  const isLive = !!l && !("error" in l);
  const guardrails: Guardrails = isLive ? (l as { guardrails: Guardrails }).guardrails : snapshot.guardrails;
  const walletRows: WalletRow[] = isLive ? (l as { wallets: WalletRow[] }).wallets : snapshot.wallets;
  const agent = snapshot.address as Address;

  const wallets = await Promise.all(
    walletRows.map(async (w) => {
      const c = CHAINS[w.chain_selector];
      const row = { chain: c?.name ?? w.chain_selector, chainSelector: w.chain_selector, address: w.wallet_address, createdAt: w.created_at, explorer: c ? c.explorer + w.wallet_address : null, owner: null as string | null, ownerOk: null as boolean | null, usdc: null as number | null };
      if (!c) return row;
      const client = createPublicClient({ chain: c.chain, transport: http() });
      const [owner, bal] = await Promise.allSettled([
        withTimeout(client.readContract({ address: w.wallet_address as Address, abi: OWNER_ABI, functionName: "owner" })),
        usdcOf(w.chain_selector) ? withTimeout(client.readContract({ address: usdcOf(w.chain_selector)!, abi: erc20Abi, functionName: "balanceOf", args: [w.wallet_address as Address] })) : Promise.reject(new Error("no usdc")),
      ]);
      if (owner.status === "fulfilled") {
        row.owner = owner.value as string;
        row.ownerOk = (owner.value as string).toLowerCase() === agent.toLowerCase();
      }
      if (bal.status === "fulfilled") row.usdc = Number(bal.value) / 1e6;
      return row;
    }),
  );

  let feeUsdc: number | null = null;
  try {
    const client = createPublicClient({ chain: base, transport: http() });
    feeUsdc = Number(await withTimeout(client.readContract({ address: usdcOf("15971525489660198786")!, abi: erc20Abi, functionName: "balanceOf", args: [agent] }))) / 1e6;
  } catch {
    /* RPC unreachable */
  }

  const supportedCounts = Object.fromEntries(
    Object.entries(policy.chains).map(([name, c]) => [name, policy.supportedTokens.filter((t) => t.chainSelector === c.chainSelector).length]),
  );

  const body = {
    source: isLive ? "live" : "snapshot",
    liveError: l && "error" in l ? l.error : null,
    checkedAt: isLive ? new Date().toISOString() : snapshot.checkedAt,
    agent: { name: snapshot.name, address: snapshot.address, agentId: snapshot.agentId, organizationId: snapshot.organizationId, linkedAt: snapshot.linkedAt },
    guardrails,
    wallets,
    feeUsdc,
    policy: { denylist: policy.denylist, allowOnlySupported: policy.allowOnlySupported, supportedCounts, updatedAt: policy.updatedAt },
  };
  cache = { at: Date.now(), body };
  return NextResponse.json(body);
}
