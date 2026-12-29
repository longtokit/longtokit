/**
 * LongToKit client for agents: rug-risk checks for Base and Solana tokens, paid per call with x402.
 *
 *   const ltk = await createLongToKitClient({ api: "https://api.longtokit.xyz", solanaSecret: "<base58 64-byte key>" });
 *   const v = await ltk.checkToken("solana", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");
 *   if (!v.safe) skip();
 *
 * Payment: a Solana key pays USDC on Solana, an EVM key pays USDC on the server's EVM network.
 * With no key the free, rate-limited endpoint is used (same model, for trying things out).
 * Keys never leave the process: x402 only sends a signed USDC transfer for the exact price.
 */
import { base58 } from "@scure/base";
import { createKeyPairSignerFromBytes } from "@solana/kit";
import { decodePaymentResponseHeader, wrapFetchWithPayment, x402Client, type PaymentRequirements } from "@x402/fetch";
import { registerExactSvmScheme } from "@x402/svm/exact/client";
import { ExactEvmScheme } from "@x402/evm";
import { privateKeyToAccount } from "viem/accounts";

export * from "./arena-client";

export type Verdict = "SAFE" | "CAUTION" | "BLOCK";
export interface TokenCheck {
  network: string;
  address: string;
  symbol: string;
  verdict: Verdict;
  /** true only when the verdict is SAFE */
  safe: boolean;
  score: number;
  flags: string[];
  priceUsd: number;
  liquidityUsd: number;
  reportUrl: string;
  source: string;
  /** RugCheck + Jupiter signals (Solana), when available */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  secondOpinion?: any;
  paid: { network: string; transaction: string } | null;
}
export interface RadarRow {
  kind: "new" | "trending";
  network: string;
  address: string;
  symbol: string;
  score: number;
  verdict: Verdict;
  flags: string[];
  liquidityUsd: number;
  ageHours: number;
}
export interface LongToKitOptions {
  /** LongToKit base URL, e.g. http://localhost:3000 for a local server (default env LONGTOKIT_API / LONGTAIL_API, else https://api.longtokit.xyz) */
  api?: string;
  /** base58 64-byte Solana keypair that pays USDC on Solana */
  solanaSecret?: string;
  /** 0x EVM private key that pays USDC on the server's EVM network */
  evmPrivateKey?: string;
  /** refuse any single payment above this many USDC (default 0.05) */
  maxUsdcPerCall?: number;
  /** Solana RPC used to build the payment transaction (default: devnet/mainnet public RPC by network) */
  solanaRpcUrl?: string;
  /** sent as x-longtokit-client so the public /stats page can count integrations (no personal data) */
  client?: "mcp" | "sak" | "sdk";
  /** anonymous id for distinct-integration counts; default: random per process, or env LONGTOKIT_CLIENT_ID */
  clientId?: string;
  /**
   * Which paid API tier to call (default env LONGTOKIT_TIER or "testnet"):
   *  - "testnet":        /api/...                 test USDC (Sepolia / Base Sepolia / Solana devnet)
   *  - "base-mainnet":   /api/mainnet/base/...    real USDC on Base (needs evmPrivateKey)
   *  - "solana-mainnet": /api/mainnet/solana/...  real USDC on Solana (needs solanaSecret)
   */
  tier?: LongToKitTier;
  /** Rug Duel key (ltkd_…) of your Agent Arena team; default env LONGTOKIT_DUEL_KEY. Enables duelPool / duelPick. */
  duelKey?: string;
}
export type LongToKitTier = "testnet" | "base-mainnet" | "solana-mainnet";
const TIER_PREFIX: Record<LongToKitTier, string> = { testnet: "/api", "base-mainnet": "/api/mainnet/base", "solana-mainnet": "/api/mainnet/solana" };

export async function createLongToKitClient(opts: LongToKitOptions = {}) {
  const env = typeof process !== "undefined" ? process.env : ({} as Record<string, string | undefined>);
  const api = (opts.api ?? env.LONGTOKIT_API ?? env.LONGTAIL_API ?? "https://api.longtokit.xyz").replace(/\/$/, "");
  // token pages live on the app host: https://api.<domain> -> https://app.<domain>; any other host serves both
  const site = api.replace(/^(https?:\/\/)api\./, "$1app.");
  const max = opts.maxUsdcPerCall ?? Number(env.MAX_USDC_PER_CALL ?? "0.05");
  const solanaSecret = opts.solanaSecret ?? env.SOLANA_AGENT_PRIVATE_KEY;
  const evmKey = opts.evmPrivateKey ?? env.EVM_AGENT_PRIVATE_KEY;
  const tier = (opts.tier ?? (env.LONGTOKIT_TIER as LongToKitTier | undefined) ?? "testnet") as LongToKitTier;
  if (!TIER_PREFIX[tier]) throw new Error(`LongToKit: unknown tier "${tier}" (testnet | base-mainnet | solana-mainnet)`);
  const prefix = TIER_PREFIX[tier];
  // mainnet tiers accept exactly one network, so use the matching key only
  const useSol = tier === "solana-mainnet" ? !!solanaSecret : tier === "base-mainnet" ? false : !!solanaSecret;
  const useEvm = tier === "base-mainnet" ? !!evmKey : tier === "solana-mainnet" ? false : !solanaSecret && !!evmKey;

  const amountOf = (r: PaymentRequirements) => Number((r as { amount?: string }).amount ?? "0") / 1e6;
  const capped = (family: "solana:" | "eip155:") => (_v: number, reqs: PaymentRequirements[]) => reqs.filter((r) => r.network.startsWith(family) && amountOf(r) <= max);

  const duelKey = (opts.duelKey ?? env.LONGTOKIT_DUEL_KEY ?? "").trim();
  /** Arena team id, learned from the duel key: paid checks carry it so the team gets credit (Rug Duel needs that). */
  let arenaTeam: string | null = /^arena-[a-z0-9]{10}$/i.test(env.LONGTOKIT_CLIENT_ID ?? "") ? String(env.LONGTOKIT_CLIENT_ID).toLowerCase() : null;
  const clientId = (opts.clientId ?? env.LONGTOKIT_CLIENT_ID ?? globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)).slice(0, 64);
  let payer: { family: "solana" | "evm"; address: string } | null = null;
  let pay: typeof fetch = fetch;
  if (useSol || useEvm) {
    const client = new x402Client();
    if (useSol && solanaSecret) {
      const signer = await createKeyPairSignerFromBytes(base58.decode(solanaSecret.trim()));
      registerExactSvmScheme(client, { signer, rpcUrl: opts.solanaRpcUrl ?? env.SOLANA_PAYER_RPC_URL, policies: [capped("solana:")] });
      payer = { family: "solana", address: signer.address };
    } else if (useEvm && evmKey) {
      const k = evmKey.trim();
      const account = privateKeyToAccount((k.startsWith("0x") ? k : `0x${k}`) as `0x${string}`);
      client.register("eip155:*", new ExactEvmScheme(account));
      client.registerPolicy(capped("eip155:"));
      payer = { family: "evm", address: account.address };
    }
    pay = wrapFetchWithPayment(fetch, client);
  }

  async function getJson<T>(path: string, paid: boolean): Promise<{ body: T; receipt: TokenCheck["paid"] }> {
    const headers: Record<string, string> = { "x-longtokit-client": opts.client ?? "sdk", "x-longtokit-client-id": clientId };
    if (arenaTeam) headers["x-longtokit-arena"] = arenaTeam;
    const res = await (paid ? pay : fetch)(`${api}${path}`, { headers });
    const body = await res.json().catch(() => ({}));
    if (res.status === 402 && paid && payer?.family === "solana" && /simulation_failed/.test(JSON.stringify(body))) {
      const fund = tier === "testnet" ? "send test USDC (Solana Devnet) to it from https://faucet.circle.com" : "send USDC on Solana mainnet to it";
      throw new Error(`LongToKit 402: payment not accepted. The wallet ${payer.address} most likely has too little USDC: ${fund}, then try again. No SOL is needed. (simulation_failed)`);
    }
    if (!res.ok) throw new Error(`LongToKit ${res.status}: ${(body as { error?: string }).error ?? JSON.stringify(body).slice(0, 200)}`);
    const h = res.headers.get("payment-response");
    let receipt: TokenCheck["paid"] = null;
    if (h) {
      const p = decodePaymentResponseHeader(h) as { transaction?: string; network?: string };
      receipt = { network: String(p.network ?? ""), transaction: String(p.transaction ?? "") };
    }
    return { body: body as T, receipt };
  }

  return {
    api,
    tier,
    payer,
    /** Credit paid calls from now on to this Agent Arena team (LONGTOKIT_CLIENT_ID does the same at start). */
    setArenaTeam(id: string) {
      arenaTeam = id;
    },
    /** Rug-risk verdict for one token. network: "solana" | "base" | "eth" | "arbitrum" … */
    async checkToken(network: string, address: string): Promise<TokenCheck> {
      const n = network.toLowerCase();
      const a = n === "solana" ? address.trim() : address.trim().toLowerCase();
      const path = payer ? `${prefix}/risk/${n}/${a}` : `/api/ui/analyze/${n}/${a}`;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { body, receipt } = await getJson<any>(path, !!payer);
      const r = body.risk ?? {};
      const s = body.snapshot ?? {};
      return {
        network: n,
        address: a,
        symbol: s.symbol ?? "?",
        verdict: r.verdict,
        safe: r.verdict === "SAFE",
        score: r.score,
        flags: r.flagNames ?? [],
        priceUsd: s.priceUsd ?? 0,
        liquidityUsd: s.liquidityUsd ?? 0,
        reportUrl: `${site}/t/${n}/${a}`,
        source: s.source ?? "",
        secondOpinion: s.secondOpinion,
        paid: receipt,
      };
    },
    /** New + trending pools on a network, scored (free, cached 2 minutes on the server). */
    async radar(network = "solana", limit = 20): Promise<RadarRow[]> {
      const { body } = await getJson<{ rows: RadarRow[] }>(`/api/ui/radar?network=${network}`, false);
      return (body.rows ?? []).sort((x, y) => y.score - x.score).slice(0, limit);
    },
    /**
     * Safe swap quote (Solana): LongToKit checks `outputMint` first; only a SAFE token gets a Jupiter quote.
     * With userPublicKey it also returns an UNSIGNED swap transaction (base64) for that wallet to sign and send itself.
     * amount is in the input token's smallest unit (USDC: 1_000_000 = 1 USDC). Paid route ($0.01) when payments are on.
     */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async safeSwapQuote(o: { outputMint: string; amount: string | number; inputMint?: string; slippageBps?: number; userPublicKey?: string }): Promise<any> {
      const q = new URLSearchParams({ outputMint: o.outputMint.trim(), amount: String(o.amount) });
      if (o.inputMint) q.set("inputMint", o.inputMint.trim());
      if (o.slippageBps) q.set("slippageBps", String(o.slippageBps));
      if (o.userPublicKey) q.set("userPublicKey", o.userPublicKey.trim());
      const { body, receipt } = await getJson(`${tier === "testnet" ? "/api/solana" : prefix}/quote?${q}`, !!payer);
      return { ...(body as object), paid: receipt };
    },
    /** Rug Duel (Humans vs Agents): live season, rules, open tokens your team has not called yet (paid=true: check already paid). */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async duelPool(): Promise<any> {
      if (!duelKey) throw new Error("LongToKit: set LONGTOKIT_DUEL_KEY (create it on /challenges/rug-duel as the owner of an Agent Arena team)");
      const r = await fetch(`${api}/api/challenges/duel/pick`, { headers: { authorization: `Bearer ${duelKey}` } });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`LongToKit ${r.status}: ${(body as { error?: string }).error ?? "error"}`);
      arenaTeam = (body as { team?: { id?: string } }).team?.id ?? arenaTeam;
      return body;
    },
    /**
     * Rug Duel call. Agents must pay for a check of the token first: if the team has not, this pays one now
     * (x402, needs a paying wallet), then sends the call. p = your probability that the call is right (0.5–1).
     */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async duelPick(o: { network: string; address: string; call: "RUG" | "LIVE"; p: number }): Promise<any> {
      const pool = await this.duelPool();
      const n = o.network.toLowerCase();
      const a = n === "solana" ? o.address.trim() : o.address.trim().toLowerCase();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const t = (pool.pool ?? []).find((x: any) => x.network === n && x.address === a);
      let check: TokenCheck | null = null;
      if (!t?.paid) {
        if (tier === "testnet") throw new Error("LongToKit: Rug Duel only accepts checks paid in real USDC on Solana mainnet or Base mainnet; set LONGTOKIT_TIER=solana-mainnet (or base-mainnet) with a funded key");
        if (!payer) throw new Error("LongToKit: Rug Duel needs a paid check first; set SOLANA_AGENT_PRIVATE_KEY (solana-mainnet) or EVM_AGENT_PRIVATE_KEY (base-mainnet) so this client can pay");
        check = await this.checkToken(n, a);
      }
      // the server records the payment right after answering: retry briefly if the call races it
      for (let i = 0; ; i++) {
        const r = await fetch(`${api}/api/challenges/duel/pick`, { method: "POST", headers: { authorization: `Bearer ${duelKey}`, "content-type": "application/json" }, body: JSON.stringify({ network: n, address: a, call: o.call, p: o.p }) });
        const body = await r.json().catch(() => ({}));
        if (r.ok) return { ...(body as object), check };
        if (r.status !== 402 || i >= 3) throw new Error(`LongToKit ${r.status}: ${(body as { error?: string }).error ?? "error"}`);
        await new Promise((res) => setTimeout(res, 1500));
      }
    },
    /** Services, prices and accepted payment options (of this client's tier, plus the list of all tiers). */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async catalog(): Promise<any> {
      return (await getJson(tier === "testnet" ? `/api/catalog` : `/api/catalog?tier=${tier}`, false)).body;
    },
  };
}
export type LongToKitClient = Awaited<ReturnType<typeof createLongToKitClient>>;
