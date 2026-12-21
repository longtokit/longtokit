/**
 * LongToKit plugin for Solana Agent Kit v2: check a token's rug risk BEFORE the agent trades it.
 *
 *   import { SolanaAgentKit } from "solana-agent-kit";
 *   import TokenPlugin from "@solana-agent-kit/plugin-token";
 *   import { createLongToKitPlugin } from "./integrations/solana-agent-kit";
 *
 *   const agent = new SolanaAgentKit(wallet, RPC_URL, {})
 *     .use(TokenPlugin)
 *     .use(createLongToKitPlugin({ api: "https://api.longtokit.xyz", solanaSecret: process.env.SOLANA_AGENT_PRIVATE_KEY }));
 *
 *   await agent.methods.longtokitAssertSafe(mint);   // throws unless SAFE
 *   // … then swap with the token plugin
 *
 * Follows the SAK v2 plugin shape (name, methods, actions, initialize). No dependency on solana-agent-kit
 * itself, so it also works with any framework that accepts { name, description, schema, handler } tools.
 */
import { z } from "zod";
import { createLongToKitClient, type LongToKitClient, type LongToKitOptions, type TokenCheck } from "../../sdk/longtokit-client";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Agent = any;

/** SAK passes the agent as the first argument to plugin methods in some versions; accept both call styles. */
const dropAgent = (args: unknown[]) => (args.length && typeof args[0] === "object" && args[0] !== null && ("wallet" in (args[0] as object) || "connection" in (args[0] as object)) ? args.slice(1) : args);

export class TokenNotSafeError extends Error {
  constructor(public readonly check: TokenCheck) {
    super(`LongToKit: ${check.symbol} (${check.network}) is ${check.verdict}, risk ${check.score}/100${check.flags.length ? ` [${check.flags.join(", ")}]` : ""}. Not trading. ${check.reportUrl}`);
    this.name = "TokenNotSafeError";
  }
}

export function createLongToKitPlugin(options: LongToKitOptions = {}) {
  let client: Promise<LongToKitClient> | null = null;
  const ltk = () => (client ??= createLongToKitClient({ client: "sak", ...options }));

  const checkToken = async (...args: unknown[]): Promise<TokenCheck> => {
    const [mint, network = "solana"] = dropAgent(args) as [string, string?];
    return (await ltk()).checkToken(network, mint);
  };
  const assertSafe = async (...args: unknown[]): Promise<TokenCheck> => {
    const c = await checkToken(...args);
    if (!c.safe) throw new TokenNotSafeError(c);
    return c;
  };
  const rugRadar = async (...args: unknown[]) => {
    const [network = "solana", limit = 10] = dropAgent(args) as [string?, number?];
    return (await ltk()).radar(network, limit);
  };

  const checkAction = {
    name: "LONGTOKIT_CHECK_TOKEN_RISK",
    similes: ["check token risk", "is this token a rug", "rug check", "honeypot check", "is it safe to buy", "token safety", "check mint authority", "check freeze authority"],
    description:
      "Rug / honeypot risk check for a Solana (or Base) token BEFORE buying, swapping or approving it. Returns verdict SAFE, CAUTION or BLOCK, a 0-100 score and flags such as FREEZE_AUTHORITY, MINT_AUTHORITY, PERMANENT_DELEGATE, TRANSFER_FEE_HIGH, LOW_LIQUIDITY, WHALE_CONCENTRATION. Only trade when the verdict is SAFE.",
    examples: [
      [
        {
          input: { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
          output: { status: "success", verdict: "SAFE", score: 0, flags: [], symbol: "Bonk" },
          explanation: "BONK has deep liquidity and no active mint or freeze authority.",
        },
      ],
    ],
    schema: z.object({
      mint: z.string().min(32).describe("Token mint (Solana) or 0x address (EVM)"),
      network: z.enum(["solana", "base", "eth", "arbitrum"]).default("solana"),
    }),
    handler: async (_agent: Agent, input: Record<string, unknown>) => {
      try {
        const c = await checkToken(String(input.mint), String(input.network ?? "solana"));
        return { status: "success", ...c, message: c.safe ? `${c.symbol} looks safe to trade (score ${c.score}).` : `Do not trade ${c.symbol}: ${c.verdict} (score ${c.score}) ${c.flags.join(", ")}` };
      } catch (e) {
        return { status: "error", message: (e as Error).message };
      }
    },
  };

  const radarAction = {
    name: "LONGTOKIT_RUG_RADAR",
    similes: ["rug radar", "new risky tokens", "which new tokens are rugs", "scan new pools", "trending token risk"],
    description: "The current Rug Radar batch on Solana (or Base): up to 100 newly launched and trending tokens, re-scored every 4 hours, each with a LongToKit risk verdict. Free.",
    examples: [[{ input: { network: "solana", limit: 5 }, output: { status: "success", rows: [{ symbol: "XYZ", verdict: "BLOCK", score: 100 }] }, explanation: "Shows the riskiest new pools first." }]],
    schema: z.object({ network: z.enum(["solana", "base"]).default("solana"), limit: z.number().int().min(1).max(100).default(10) }),
    handler: async (_agent: Agent, input: Record<string, unknown>) => {
      try {
        return { status: "success", rows: await rugRadar(String(input.network ?? "solana"), Number(input.limit ?? 10)) };
      } catch (e) {
        return { status: "error", message: (e as Error).message };
      }
    },
  };

  /** Jupiter quote only for SAFE tokens; with userPublicKey also an unsigned tx the agent's own wallet signs. */
  const safeSwapQuote = async (...args: unknown[]) => {
    const [o] = dropAgent(args) as [Parameters<LongToKitClient["safeSwapQuote"]>[0]];
    return (await ltk()).safeSwapQuote(o);
  };

  return {
    name: "longtokit",
    methods: { longtokitCheckToken: checkToken, longtokitAssertSafe: assertSafe, longtokitRugRadar: rugRadar, longtokitSafeSwapQuote: safeSwapQuote },
    actions: [checkAction, radarAction],
    initialize(_agent: Agent) {
      void ltk(); // warm up (loads the payer key, if any)
    },
  };
}

/** Default plugin configured from env: LONGTOKIT_API, SOLANA_AGENT_PRIVATE_KEY, MAX_USDC_PER_CALL. */
const LongToKitPlugin = createLongToKitPlugin();
export default LongToKitPlugin;
