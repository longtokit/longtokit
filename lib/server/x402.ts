import { normAddr } from "@/core/networks";
import "server-only";
import { after, NextResponse, type NextRequest } from "next/server";
import { withX402, x402ResourceServer } from "@x402/next";
import { HTTPFacilitatorClient, type FacilitatorClient } from "@x402/core/server";
import { x402Facilitator } from "@x402/core/facilitator";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { ExactEvmScheme as ExactEvmFacilitatorScheme } from "@x402/evm/exact/facilitator";
import { toFacilitatorEvmSigner } from "@x402/evm";
import { ExactSvmScheme } from "@x402/svm/exact/server";
import { createWalletClient, http, publicActions } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { HttpError } from "./data";
import { clientIp, rateLimit } from "./ratelimit";

const clean = (v?: string) => (v ?? "").split(/\s+#/)[0].replace(/^#.*/, "").trim() || undefined;

export const PAY_TO = clean(process.env.X402_PAY_TO) as `0x${string}` | undefined;
/** Default: Ethereum Sepolia, the same chain as the contracts, so wallets never switch networks. */
export const X402_NETWORK = (clean(process.env.X402_NETWORK) ?? "eip155:11155111") as `${string}:${string}`;
export const SEPOLIA_NETWORK = "eip155:11155111";
const FACILITATOR = clean(process.env.X402_FACILITATOR) ?? "https://x402.org/facilitator";

// ---------------- Solana (S2) ----------------
export const SOLANA_MAINNET = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
export const SOLANA_DEVNET = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
/** Base58 wallet that receives Solana USDC. Unset = Solana payments off. */
export const SOL_PAY_TO = clean(process.env.X402_SOLANA_PAY_TO);
/** Default: Solana devnet (free test USDC, public x402.org facilitator pays the fee). */
export const SOL_NETWORK = (() => {
  const v = clean(process.env.X402_SOLANA_NETWORK) ?? "devnet";
  return (v === "mainnet" ? SOLANA_MAINNET : v === "devnet" ? SOLANA_DEVNET : v) as `${string}:${string}`;
})();
/** Facilitator that settles Solana payments. x402.org supports devnet only; use a mainnet facilitator (e.g. CDP) for mainnet. */
const SOL_FACILITATOR = clean(process.env.X402_SOLANA_FACILITATOR) ?? "https://x402.org/facilitator";

/** USDC used for payments, per network (Circle testnet USDC). */
export const USDC_BY_NETWORK: Record<string, `0x${string}`> = {
  "eip155:11155111": "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
  "eip155:84532": "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  "eip155:8453": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  [SOLANA_DEVNET]: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU" as `0x${string}`,
  [SOLANA_MAINNET]: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" as `0x${string}`,
};

export const NETWORK_LABEL: Record<string, string> = {
  "eip155:11155111": "Ethereum Sepolia",
  "eip155:84532": "Base Sepolia",
  "eip155:8453": "Base",
  [SOLANA_DEVNET]: "Solana Devnet",
  [SOLANA_MAINNET]: "Solana",
};

// ---------------- Mainnet tiers (Agent API: Base Mainnet / Solana Mainnet) ----------------
/**
 * Three separate API tiers, each with its own URL prefix and its own 402 challenge:
 *  - testnet:        /api/...                  (Ethereum/Base Sepolia + Solana devnet, test USDC; free preview when unset)
 *  - base-mainnet:   /api/mainnet/base/...     (real USDC on Base, eip155:8453)
 *  - solana-mainnet: /api/mainnet/solana/...   (real USDC on Solana mainnet)
 * Mainnet tiers are never free: without a payTo wallet and a facilitator they answer 503 "not configured".
 */
export type ApiTier = "testnet" | "base-mainnet" | "solana-mainnet";
export const API_TIERS: ApiTier[] = ["testnet", "base-mainnet", "solana-mainnet"];
export const BASE_MAINNET = "eip155:8453";
export const BASE_MAINNET_PAY_TO = clean(process.env.X402_BASE_MAINNET_PAY_TO);
export const SOL_MAINNET_PAY_TO = clean(process.env.X402_SOLANA_MAINNET_PAY_TO);
/** Optional: any x402 v2 facilitator URL for mainnet (self-hosted x402-rs, PayAI…). Default: Coinbase CDP facilitator. */
const MAINNET_FACILITATOR = clean(process.env.X402_MAINNET_FACILITATOR);
const MAINNET_FACILITATOR_TOKEN = clean(process.env.X402_MAINNET_FACILITATOR_TOKEN);
export const CDP_FACILITATOR_URL = clean(process.env.X402_CDP_FACILITATOR_URL) ?? "https://api.cdp.coinbase.com/platform/v2/x402";
const CDP_KEY_ID = clean(process.env.CDP_API_KEY_ID);
// the secret may be a multi-line PEM: only trim it, never strip "#…" parts
const CDP_KEY_SECRET = (process.env.CDP_API_KEY_SECRET ?? "").replace(/\\n/g, "\n").trim() || undefined;
const isEvmAddr = (v?: string) => !!v && /^0x[0-9a-fA-F]{40}$/.test(v);
const isSolAddr = (v?: string) => !!v && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v);

export type TierInfo = {
  id: ApiTier;
  label: string;
  mainnet: boolean;
  basePath: string;
  status: "live" | "preview" | "not_configured";
  facilitator: "in-process" | "x402.org" | "cdp" | "custom" | null;
  missing: string[];
  options: { network: `${string}:${string}`; label: string; asset: string; payTo: string; family: "evm" | "solana" }[];
};

function mainnetFacilitatorKind(): { kind: "cdp" | "custom" | null; missing: string[] } {
  if (MAINNET_FACILITATOR) return { kind: "custom", missing: [] };
  // Secret API key only: ID = UUID (or organizations/…/apiKeys/…), secret = base64 Ed25519 (64 bytes) or EC PEM.
  // A Client API key or a swapped pair would only fail later, after the buyer already signed.
  const idOk = !!CDP_KEY_ID && (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(CDP_KEY_ID) || /^organizations\/[^/]+\/apiKeys\/[^/]+$/.test(CDP_KEY_ID));
  const secOk = !!CDP_KEY_SECRET && (CDP_KEY_SECRET.includes("BEGIN EC PRIVATE KEY") || (/^[A-Za-z0-9+/]+={0,2}$/.test(CDP_KEY_SECRET) && Buffer.from(CDP_KEY_SECRET, "base64").length === 64));
  if (idOk && secOk) return { kind: "cdp", missing: [] };
  return {
    kind: null,
    missing: [
      ...(idOk ? [] : [CDP_KEY_ID ? "CDP_API_KEY_ID (invalid format: use the Secret API key ID, a UUID)" : "CDP_API_KEY_ID"]),
      ...(secOk ? [] : [CDP_KEY_SECRET ? "CDP_API_KEY_SECRET (invalid format: base64 Ed25519 or EC PEM)" : "CDP_API_KEY_SECRET"]),
    ],
  };
}

export function tierInfo(tier: ApiTier): TierInfo {
  if (tier === "testnet") {
    const options = paymentOptions();
    return {
      id: tier,
      label: "Testnet / Devnet",
      mainnet: false,
      basePath: "/api",
      status: options.length ? "live" : "preview",
      facilitator: !options.length ? null : PAY_TO && X402_NETWORK === SEPOLIA_NETWORK ? "in-process" : "x402.org",
      missing: options.length ? [] : ["X402_PAY_TO or X402_SOLANA_PAY_TO"],
      options,
    };
  }
  const f = mainnetFacilitatorKind();
  const base = tier === "base-mainnet";
  const payTo = base ? BASE_MAINNET_PAY_TO : SOL_MAINNET_PAY_TO;
  const payEnv = base ? "X402_BASE_MAINNET_PAY_TO" : "X402_SOLANA_MAINNET_PAY_TO";
  const validPay = base ? isEvmAddr(payTo) : isSolAddr(payTo);
  const missing = [...(validPay ? [] : [payTo ? `${payEnv} (invalid address)` : payEnv]), ...f.missing];
  const network = (base ? BASE_MAINNET : SOLANA_MAINNET) as `${string}:${string}`;
  return {
    id: tier,
    label: base ? "Base Mainnet" : "Solana Mainnet",
    mainnet: true,
    basePath: base ? "/api/mainnet/base" : "/api/mainnet/solana",
    status: missing.length ? "not_configured" : "live",
    facilitator: f.kind,
    missing,
    options: validPay ? [{ network, label: NETWORK_LABEL[network], asset: USDC_BY_NETWORK[network], payTo: payTo!, family: base ? "evm" : "solana" }] : [],
  };
}

/** Every way a buyer can pay, as advertised in the 402 challenge (first = preferred). */
export function paymentOptions() {
  const out: { network: `${string}:${string}`; label: string; asset: string; payTo: string; family: "evm" | "solana" }[] = [];
  if (PAY_TO) out.push({ network: X402_NETWORK, label: NETWORK_LABEL[X402_NETWORK] ?? X402_NETWORK, asset: USDC_BY_NETWORK[X402_NETWORK], payTo: PAY_TO, family: "evm" });
  if (SOL_PAY_TO) out.push({ network: SOL_NETWORK, label: NETWORK_LABEL[SOL_NETWORK] ?? SOL_NETWORK, asset: USDC_BY_NETWORK[SOL_NETWORK], payTo: SOL_PAY_TO, family: "solana" });
  return out;
}
export const PAYMENTS_ON = !!(PAY_TO || SOL_PAY_TO);

/**
 * The public x402.org facilitator only settles on Base Sepolia. For Ethereum Sepolia we run the facilitator
 * in-process: it verifies the payer's EIP-3009 signature and submits USDC.transferWithAuthorization itself,
 * paying the gas from FACILITATOR_PRIVATE_KEY (falls back to AGENT_PRIVATE_KEY).
 */
function localSepoliaFacilitator(): FacilitatorClient {
  const raw = clean(process.env.FACILITATOR_PRIVATE_KEY) ?? clean(process.env.AGENT_PRIVATE_KEY);
  if (!raw) throw new Error("x402 on Ethereum Sepolia needs FACILITATOR_PRIVATE_KEY (or AGENT_PRIVATE_KEY) with a little Sepolia ETH for gas.");
  const account = privateKeyToAccount((raw.startsWith("0x") ? raw : `0x${raw}`) as `0x${string}`);
  const rpc = clean(process.env.SEPOLIA_RPC_URL) ?? "https://ethereum-sepolia-rpc.publicnode.com";
  const client = createWalletClient({ account, chain: sepolia, transport: http(rpc) }).extend(publicActions);
  const signer = toFacilitatorEvmSigner(Object.assign(client, { address: account.address }) as never);
  const facilitator = new x402Facilitator().register(SEPOLIA_NETWORK as `${string}:${string}`, new ExactEvmFacilitatorScheme(signer));
  return facilitator as unknown as FacilitatorClient;
}

export const CATALOG = [
  {
    id: "longtail.risk",
    route: "/api/risk/[network]/[address]",
    endpoint: "GET /api/risk/:network/:address  (network = base | solana | eth | arbitrum …)",
    price: "$0.01",
    description: "Rug / honeypot risk score (0-100) + flags for Base and Solana tokens (Solana: mint/freeze authority, Token-2022 extensions). Same model the CRE workflow writes onchain for RugGuard.",
    chainlink: ["CRE (HTTP + consensus + EVM write)", "RugGuard onchain enforcement"],
  },
  {
    id: "longtail.sanity",
    route: "/api/sanity/[network]/[address]",
    endpoint: "GET /api/sanity/:network/:address",
    price: "$0.005",
    description: "CoinGecko USD price vs pool native price × Chainlink ETH/USD Data Feed.",
    chainlink: ["Data Feeds (ETH/USD)", "HybridSanityChecker onchain"],
  },
  {
    id: "longtail.quote",
    route: "/api/solana/quote",
    endpoint: "GET /api/solana/quote?outputMint=<mint>&amount=<raw>&inputMint=<mint, default USDC>&userPublicKey=<optional>",
    price: "$0.01",
    description: "Safe swap quote on Solana: checks the token you want to buy first; only a SAFE verdict returns a Jupiter quote (and an unsigned swap transaction for your own wallet).",
    chainlink: [],
  },
  {
    id: "longtail.airdrop",
    route: "/api/airdrop/[network]/[address]",
    endpoint: "GET /api/airdrop/:network/:address?minUsd=100&winners=5",
    price: "$0.02",
    description: "Eligibility list from CoinGecko pool trades + dataset hash + calldata for FairAirdrop.createRound (Chainlink VRF v2.5).",
    chainlink: ["VRF v2.5"],
  },
] as const;
export type ServiceId = (typeof CATALOG)[number]["id"];

/** Path suffix of each service under a mainnet tier prefix (same handler, same price, same JSON). */
const MAINNET_SUFFIX: Record<ServiceId, { route: string; endpoint: string }> = {
  "longtail.risk": { route: "/risk/[network]/[address]", endpoint: "/risk/:network/:address" },
  "longtail.sanity": { route: "/sanity/[network]/[address]", endpoint: "/sanity/:network/:address" },
  "longtail.quote": { route: "/quote", endpoint: "/quote?outputMint=<mint>&amount=<raw>&inputMint=<mint, default USDC>&userPublicKey=<optional>" },
  "longtail.airdrop": { route: "/airdrop/[network]/[address]", endpoint: "/airdrop/:network/:address?minUsd=100&winners=5" },
};

/** The service list for one tier: identical services and prices, different URL prefix and payment network. */
export function catalogFor(tier: ApiTier) {
  if (tier === "testnet") return CATALOG.map((s) => ({ ...s }));
  const prefix = tierInfo(tier).basePath;
  return CATALOG.map((s) => ({ ...s, route: prefix + MAINNET_SUFFIX[s.id].route, endpoint: `GET ${prefix}${MAINNET_SUFFIX[s.id].endpoint}` }));
}

/** CDP facilitator client: every call carries a short-lived JWT signed with the CDP API key (ES256 or Ed25519). */
function cdpFacilitator(): FacilitatorClient {
  const u = new URL(CDP_FACILITATOR_URL);
  const basePath = u.pathname.replace(/\/$/, "");
  const headers = async (path: string, method: string) => {
    const { generateJwt } = await import("@coinbase/cdp-sdk/auth");
    const jwt = await generateJwt({ apiKeyId: CDP_KEY_ID!, apiKeySecret: CDP_KEY_SECRET!, requestMethod: method, requestHost: u.host, requestPath: path, expiresIn: 120 });
    return { Authorization: `Bearer ${jwt}`, "Correlation-Context": "sdkLanguage=typescript,source=longtokit" };
  };
  return new HTTPFacilitatorClient({
    url: CDP_FACILITATOR_URL,
    createAuthHeaders: async () => {
      const [verify, settle, supported] = await Promise.all([headers(`${basePath}/verify`, "POST"), headers(`${basePath}/settle`, "POST"), headers(`${basePath}/supported`, "GET")]);
      return { verify, settle, supported };
    },
  });
}

function mainnetFacilitator(): FacilitatorClient {
  if (MAINNET_FACILITATOR) {
    const h = MAINNET_FACILITATOR_TOKEN ? { Authorization: `Bearer ${MAINNET_FACILITATOR_TOKEN}` } : undefined;
    return new HTTPFacilitatorClient({ url: MAINNET_FACILITATOR, ...(h ? { createAuthHeaders: async () => ({ verify: h, settle: h, supported: h }) } : {}) });
  }
  return cdpFacilitator();
}

const mainnetServers: Partial<Record<ApiTier, x402ResourceServer>> = {};
function mainnetResourceServer(tier: Exclude<ApiTier, "testnet">) {
  if (!mainnetServers[tier]) {
    const s = new x402ResourceServer(mainnetFacilitator());
    if (tier === "base-mainnet") s.register(BASE_MAINNET as `${string}:${string}`, new ExactEvmScheme());
    else s.register(SOLANA_MAINNET as `${string}:${string}`, new ExactSvmScheme());
    mainnetServers[tier] = s;
  }
  return mainnetServers[tier]!;
}

/** Ask the mainnet facilitator which networks it settles (GET /supported). Used by /setup readiness checks. */
export async function probeMainnetFacilitator(): Promise<{ ok: boolean; networks: string[]; error?: string }> {
  try {
    const sup = (await mainnetFacilitator().getSupported()) as { kinds?: { network: string }[] };
    return { ok: true, networks: [...new Set((sup.kinds ?? []).map((k) => k.network))] };
  } catch (e) {
    return { ok: false, networks: [], error: (e as Error).message.slice(0, 200) };
  }
}
export const MAINNET_FACILITATOR_CONFIGURED = () => mainnetFacilitatorKind().kind !== null;

let server: x402ResourceServer | null = null;
function resourceServer() {
  if (!server) {
    const facilitators: FacilitatorClient[] = [];
    if (PAY_TO) facilitators.push(X402_NETWORK === SEPOLIA_NETWORK ? localSepoliaFacilitator() : new HTTPFacilitatorClient({ url: FACILITATOR }));
    if (SOL_PAY_TO && !(PAY_TO && X402_NETWORK !== SEPOLIA_NETWORK && SOL_FACILITATOR === FACILITATOR)) facilitators.push(new HTTPFacilitatorClient({ url: SOL_FACILITATOR }));
    server = new x402ResourceServer(facilitators);
    if (PAY_TO) server.register(X402_NETWORK, new ExactEvmScheme());
    if (SOL_PAY_TO) server.register(SOL_NETWORK, new ExactSvmScheme());
  }
  return server;
}

type Handler = (req: NextRequest) => Promise<NextResponse>;

export function json(fn: (req: NextRequest) => Promise<unknown>): Handler {
  return async (req) => {
    // paid calls carry a payment header; everything else is free and rate limited per IP
    const isPaid = req.headers.has("payment-signature") || req.headers.has("x-payment");
    if (!isPaid) {
      const rl = rateLimit(clientIp(req.headers));
      if (!rl.ok)
        return NextResponse.json(
          { error: `Free limit reached (${process.env.FREE_API_LIMIT_PER_MIN ?? 60} requests/min). Try again in ${rl.retryAfter}s, or call the paid API.` },
          { status: 429, headers: { "retry-after": String(rl.retryAfter) } },
        );
    }
    try {
      return NextResponse.json(await fn(req), { headers: { "x-longtail-payment": PAYMENTS_ON ? "x402" : "disabled (dev)" } });
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      return NextResponse.json({ error: (e as Error).message }, { status });
    }
  };
}

/** Wrap a paid route. Without X402_PAY_TO and X402_SOLANA_PAY_TO the route is free (dev mode). */
/** Keep the serverless function alive until a background write is done. */
function keepAlive(job: Promise<unknown>) {
  try {
    after(job);
  } catch {
    /* outside a Next request (tests): the job runs anyway */
  }
}

/** Count a payment only when the facilitator settled it (PAYMENT-RESPONSE header with success). */
function recordSettlement(req: NextRequest, res: Response, service: string) {
  try {
    const h = res.headers.get("payment-response");
    if (!h || res.status >= 400) return;
    const settle = JSON.parse(Buffer.from(h, "base64").toString()) as { success?: boolean; network?: string; payer?: string };
    if (settle.success === false || !settle.network) return;
    const sig = req.headers.get("payment-signature") ?? req.headers.get("x-payment") ?? "";
    let amountMicro = 0;
    try {
      const p = JSON.parse(Buffer.from(sig, "base64").toString()) as { accepted?: { amount?: string } };
      amountMicro = Number(p.accepted?.amount ?? 0) || 0;
    } catch {
      /* unknown amount */
    }
    keepAlive(
      import("./stats")
        .then((m) => m.trackPayment({ network: settle.network!, amountMicro, payer: settle.payer, service, contest: m.contestOf(req.headers) }))
        .catch((e) => console.error("[stats] settled payment not recorded:", (e as Error).message)),
    );
    // Agent Arena: credit the team whose id rides on the request (LONGTOKIT_CLIENT_ID=arena-…)
    recordArenaSettlement(req, res, settle.network, settle.payer, amountMicro);
  } catch {
    /* never break a paid response */
  }
}

export function recordArenaSettlement(req: NextRequest, res: Response, network: string, payer: string | undefined, amountMicro: number) {
  // Clone now: after the first await the response is already being sent, and clone() then throws "Body has already been consumed"
  const copy = res.clone();
  const job = (async () => {
    const arena = await import("./arena");
    const teamId = arena.teamIdFromHeaders(req.headers);
    if (!teamId) return;
    const { tierOfNetwork } = await import("./stats");
    const body = await copy.json().catch(() => null);
    await arena.recordArena({ teamId, tier: tierOfNetwork(network), network, url: req.url, body, payer, amountMicro });
  })().catch((e) => console.error("[arena] settled payment not recorded:", (e as Error).message));
  keepAlive(job);
}

export function paid(id: ServiceId, handler: Handler): Handler {
  if (!PAYMENTS_ON) return handler;
  const svc = CATALOG.find((s) => s.id === id)!;
  let wrapped: Handler | null = null;
  return async (req) => {
    wrapped ??= withX402(
      handler,
      { [svc.route]: { accepts: paymentOptions().map((o) => ({ scheme: "exact", price: svc.price, network: o.network, payTo: o.payTo })), description: svc.description } },
      resourceServer(),
    );
    const res = await wrapped(req);
    recordSettlement(req, res, id);
    return res;
  };
}

const CHAIN_TIER: Record<string, Exclude<ApiTier, "testnet">> = { base: "base-mainnet", solana: "solana-mainnet" };

/**
 * Wrap a mainnet route (/api/mainnet/[chain]/...). The chain segment picks the tier; each tier has its own
 * 402 challenge with exactly one accepted network. A tier that is not configured answers 503 and never serves for free.
 */
export function paidMainnet(id: ServiceId, handler: Handler): Handler {
  const wrapped: Partial<Record<ApiTier, Handler>> = {};
  return async (req) => {
    const chain = new URL(req.url).pathname.split("/").filter(Boolean)[2] ?? "";
    const tier = CHAIN_TIER[chain];
    if (!tier) return NextResponse.json({ error: `Unknown mainnet "${chain}". Use /api/mainnet/base/... or /api/mainnet/solana/...` }, { status: 404 });
    const info = tierInfo(tier);
    if (info.status !== "live")
      return NextResponse.json(
        { error: `${info.label} payments are not configured on this server yet.`, tier, missing: info.missing, docs: "/marketplace", testnet: "Use the Testnet / Devnet API at /api/... meanwhile." },
        { status: 503, headers: { "x-longtail-tier": tier } },
      );
    const svc = catalogFor(tier).find((s) => s.id === id)!;
    wrapped[tier] ??= withX402(
      handler,
      { [svc.route]: { accepts: info.options.map((o) => ({ scheme: "exact", price: svc.price, network: o.network, payTo: o.payTo })), description: `${svc.description} (paid in USDC on ${info.label})` } },
      mainnetResourceServer(tier),
    );
    let res: NextResponse;
    try {
      res = await wrapped[tier]!(req);
    } catch (e) {
      // facilitator unreachable or rejecting our CDP key: answer clearly and rebuild the client next time
      delete wrapped[tier];
      delete mainnetServers[tier];
      console.error(`[x402 ${tier}]`, (e as Error).message);
      return NextResponse.json(
        { error: `The ${info.label} payment facilitator is unavailable or rejected this server's credentials. Nothing was charged.`, tier, hint: "Server owner: run npm run check:mainnet" },
        { status: 502, headers: { "x-longtail-tier": tier } },
      );
    }
    res.headers.set("x-longtail-tier", tier);
    recordSettlement(req, res, id);
    return res;
  };
}

/** network + address are always the last two path segments: /api/risk/:n/:a and /api/mainnet/base/risk/:n/:a. */
export function params(req: NextRequest) {
  const parts = new URL(req.url).pathname.split("/").filter(Boolean);
  const network = decodeURIComponent(parts[parts.length - 2] ?? "");
  return { network, address: normAddr(network, decodeURIComponent(parts[parts.length - 1] ?? "")) };
}
