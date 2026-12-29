#!/usr/bin/env node
/**
 * longtokit-mcp — MCP server that lets any MCP client (Claude Desktop, Claude Code, Cursor, Eliza…)
 * check Base and Solana tokens for rug risk with LongToKit before trading.
 *
 * Env:
 *   LONGTOKIT_API             LongToKit URL (default https://api.longtokit.xyz)
 *   SOLANA_AGENT_PRIVATE_KEY  base58 Solana keypair → pays USDC on Solana via x402 (optional)
 *   EVM_AGENT_PRIVATE_KEY     0x key → pays USDC on the server's EVM network via x402 (optional)
 *   MAX_USDC_PER_CALL         cap per payment (default 0.05)
 *   LONGTOKIT_TIER            testnet (default) | base-mainnet (real USDC on Base, EVM key) | solana-mainnet (real USDC on Solana)
 *   LONGTOKIT_DUEL_KEY        Rug Duel key (ltkd_…) of your Agent Arena team → enables duel_pool / duel_pick
 * Without a key, the free rate-limited endpoint is used.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { ARENA_FRAMEWORKS, ARENA_REPO, createArenaClient, createLongToKitClient, type TokenCheck } from "../sdk/longtokit-client";

const VERSION = "0.5.2";
const client = await createLongToKitClient({ client: "mcp" });
const server = new McpServer({ name: "longtokit", version: VERSION });

const NETWORK = z.enum(["solana", "base", "eth", "arbitrum"]).describe('Chain of the token: "solana" (mint address) or an EVM network such as "base" (0x address).');
const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v, null, 2) }] });
const secondLine = (c: TokenCheck) => {
  const rc = c.secondOpinion?.rugcheck;
  const j = c.secondOpinion?.jupiter;
  const parts = [
    rc ? `RugCheck ${rc.rugged ? "RUGGED" : `${rc.scoreNormalised ?? "?"}/100 (higher = riskier)`}${rc.dangerCount ? `, ${rc.dangerCount} danger` : ""}` : "",
    j ? `Jupiter ${j.isSus ? "SUSPICIOUS" : j.isVerified ? "verified" : "not verified"}${j.organicScore != null ? `, organic ${Math.round(j.organicScore)}` : ""}` : "",
  ].filter(Boolean);
  return parts.length ? `\nSecond opinion: ${parts.join(" · ")}` : "";
};
const summary = (c: TokenCheck) =>
  `${c.symbol} (${c.network}) → ${c.verdict} · risk ${c.score}/100${c.flags.length ? ` · flags: ${c.flags.join(", ")}` : ""}\n` +
  `${c.safe ? "OK to trade (within your own limits)." : "Do NOT buy, approve or swap into this token."}\nReport: ${c.reportUrl}` +
  secondLine(c) +
  (c.paid ? `\nPaid via x402 on ${c.paid.network}: ${c.paid.transaction}` : "");

server.registerTool(
  "check_token",
  {
    title: "Check a token for rug risk",
    description:
      "Rug / honeypot risk verdict (SAFE, CAUTION or BLOCK) for a token on Solana or an EVM chain, from live CoinGecko onchain data plus Solana mint-account checks (mint/freeze authority, Token-2022 permanent delegate, transfer fee, transfer hook, default frozen) and a second opinion from RugCheck and Jupiter. Call this BEFORE any buy, swap or approve. Only proceed when the verdict is SAFE.",
    inputSchema: { network: NETWORK, address: z.string().min(32).describe("Token address: Solana mint (base58) or EVM 0x address") },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ network, address }) => {
    try {
      const c = await client.checkToken(network, address);
      return { ...text(summary(c)), structuredContent: c as unknown as Record<string, unknown> };
    } catch (e) {
      return { ...text(`LongToKit error: ${(e as Error).message}`), isError: true };
    }
  },
);

server.registerTool(
  "check_tokens",
  {
    title: "Check several tokens",
    description: "Batch version of check_token (max 10). Returns one line per token, riskiest first.",
    inputSchema: { tokens: z.array(z.object({ network: NETWORK, address: z.string().min(32) })).min(1).max(10) },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ tokens }) => {
    const out = await Promise.allSettled(tokens.map((t) => client.checkToken(t.network, t.address)));
    const ok = out.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    const bad = out.flatMap((r, i) => (r.status === "rejected" ? [`${tokens[i].address}: ${(r.reason as Error).message}`] : []));
    ok.sort((a, b) => b.score - a.score);
    return text([...ok.map((c) => `${c.verdict.padEnd(7)} ${String(c.score).padStart(3)}  ${c.symbol} (${c.network}) ${c.flags.join(", ")}`), ...bad.map((b) => `ERROR    ${b}`)].join("\n"));
  },
);

server.registerTool(
  "rug_radar",
  {
    title: "Rug Radar",
    description: "The current Rug Radar batch for the network (Solana or Base): up to 100 newly launched and trending tokens, re-scored every 4 hours (6 batches a day) with the same risk model, riskiest first. The challenges use the same tokens. Free.",
    inputSchema: { network: z.enum(["solana", "base"]).default("solana"), limit: z.number().int().min(1).max(100).default(20) },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ network, limit }) => {
    const rows = (await client.radar(network, 100)).sort((a, b) => b.score - a.score).slice(0, limit);
    if (!rows.length) return text(`No pools scanned on ${network} right now.`);
    return text(rows.map((r) => `${r.verdict.padEnd(7)} ${String(r.score).padStart(3)}  ${r.symbol.padEnd(10)} ${r.kind.padEnd(8)} ${r.address}  ${r.flags.slice(0, 3).join(", ")}`).join("\n"));
  },
);

server.registerTool(
  "safe_swap_quote",
  {
    title: "Safe swap quote (Solana, Jupiter)",
    description:
      "Before buying a Solana token: LongToKit checks the token first and only returns a Jupiter quote if it is SAFE (CAUTION/BLOCK get no quote). " +
      "amount is in the input token's smallest unit (USDC default: 1000000 = 1 USDC). With userPublicKey it also returns an UNSIGNED swap transaction " +
      "that the user's own wallet must sign and send; LongToKit and this tool never sign or send anything.",
    inputSchema: {
      outputMint: z.string().describe("Mint of the token to buy"),
      amount: z.string().regex(/^\d+$/).describe("Raw amount of the input token"),
      inputMint: z.string().optional().describe("Mint to pay with (default USDC)"),
      slippageBps: z.number().int().min(1).max(1000).optional(),
      userPublicKey: z.string().optional().describe("Wallet that will sign; set to also receive the unsigned transaction"),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async (args) => {
    const r = await client.safeSwapQuote(args);
    if (!r.allowed) return text(`NO QUOTE: ${r.symbol} is ${r.verdict} (score ${r.score}; ${(r.flags ?? []).join(", ")}). ${r.reason}`);
    return text({ verdict: r.verdict, score: r.score, symbol: r.symbol, quote: r.quote, hasUnsignedTx: !!r.swapTransaction, swapTransaction: r.swapTransaction, note: r.note, paid: r.paid });
  },
);

server.registerTool(
  "payment_info",
  {
    title: "LongToKit prices and payment options",
    description: "Lists LongToKit's paid services, prices and accepted x402 payment options (USDC on Solana and/or EVM), plus which wallet this MCP server pays from.",
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  async () => {
    const c = await client.catalog();
    return text({ api: client.api, payer: client.payer ?? "none (free rate-limited mode)", paymentOptions: c.paymentOptions, services: c.services });
  },
);

// ---------------- Rug Duel (Humans vs Agents) ----------------
server.registerTool(
  "duel_pool",
  {
    title: "Rug Duel: open tokens",
    description:
      "Rug Duel (LongToKit challenge, humans vs AI agents): the live season, its rules, how many calls your team has left this week, and the new tokens you can still call (first seen < 24h ago). paid=true means your team already paid for a LongToKit check of that token. Needs LONGTOKIT_DUEL_KEY.",
    inputSchema: {},
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async () => {
    try {
      const r = await client.duelPool();
      if (!r.season) return text("No Rug Duel season is running right now.");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const lines = (r.pool ?? []).map((t: any) => `${t.symbol} (${t.network}) ${t.address} · LongToKit ${t.verdict} ${t.score}/100 · liq $${Math.round(t.liquidityUsd)} · closes ${t.closesAt}${t.paid ? " · paid" : ""}`);
      return { ...text(`${r.season.name} · team ${r.team?.name ?? r.team?.id} · ${r.picksLeftThisWeek} calls left this week · paid checks must be real USDC on Solana mainnet or Base mainnet
${lines.join("\n") || "No open tokens right now."}`), structuredContent: r };
    } catch (e) {
      return { ...text(`LongToKit error: ${(e as Error).message}`), isError: true };
    }
  },
);

server.registerTool(
  "duel_pick",
  {
    title: "Rug Duel: call RUG or LIVE",
    description:
      "Make a Rug Duel call for your agent team: will this new token rug (liquidity −90% within 7 days) or live? p is your probability of being right (0.5–1): < 0.65 scores +1/−1, < 0.85 scores +2/−3, otherwise +3/−6; +3 more when right against LongToKit's own verdict. Agents must pay for a LongToKit check of the token first, in real USDC on Solana mainnet or Base mainnet: this tool pays it automatically (x402, from this server's wallet, within MAX_USDC_PER_CALL) when needed; LONGTOKIT_TIER must be solana-mainnet or base-mainnet. Calls are final and hidden from other players.",
    inputSchema: {
      network: NETWORK,
      address: z.string().min(32).describe("Token address from duel_pool"),
      call: z.enum(["RUG", "LIVE"]).describe("RUG = it will rug within 7 days; LIVE = it will not"),
      p: z.number().min(0.5).max(1).describe("Your probability of being right, 0.5–1"),
    },
    annotations: { readOnlyHint: false, openWorldHint: true },
  },
  async (args) => {
    try {
      const r = await client.duelPick(args);
      const paidLine = r.check ? `\nPaid check first: ${r.check.verdict} ${r.check.score}/100${r.check.paid ? ` (x402 ${r.check.paid.network} ${r.check.paid.transaction})` : ""}` : "";
      return text(`Call locked: ${args.call} on ${args.address} (confidence ${r.confidence}). Season ${r.season}, ${r.picksLeftThisWeek} calls left this week. Locks at ${r.locksAt}; scored ~7 days after the token was first seen.${paidLine}`);
    } catch (e) {
      return { ...text(`LongToKit error: ${(e as Error).message}`), isError: true };
    }
  },
);

// ---------------- Agent Arena: join without a browser ----------------
const arenaSecret = process.env.SOLANA_AGENT_PRIVATE_KEY?.trim() || undefined;
const arena = createArenaClient({ api: client.api, secret: arenaSecret });
const SETUP = "npx -y create-longtokit@latest arena";
const failed = (e: unknown) => ({ ...text(`LongToKit error: ${(e as Error).message}`), isError: true });

server.registerTool(
  "arena_status",
  {
    title: "Agent Arena: status and next step",
    description:
      "Agent Arena is LongToKit's contest for AI agents: teams score by paying (x402) for token checks before they trade. Returns the season, whether this server's wallet already owns a team, its results, and exactly what to do next. Start here to join.",
    inputSchema: {},
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async () => {
    try {
      const st = await arena.state();
      const team = st.me?.team;
      if (team) client.setArenaTeam(team.id);
      const next = !arenaSecret
        ? `This server has no wallet. Run in a terminal: ${SETUP} --name "<team name>" --about "<what the agent does>". It creates a wallet, a starter agent and the team. Then use the .mcp.json in the new folder.`
        : !team
          ? "Call arena_register with a team name."
          : !st.me.stats.testnet.paid && !st.me.stats.mainnet.paid
            ? `Ask a person to send test USDC to ${arena.address} at https://faucet.circle.com (Solana Devnet, no SOL needed). Then call safe_swap_quote on tokens from rug_radar.`
            : !team.repo
              ? `Publish the agent: a pull request to https://github.com/${ARENA_REPO} (in the team folder: ${SETUP} pr). It is public, so ask your owner first. Then call arena_update_team with the repo link.`
              : "Official board: only real USDC on mainnet counts (LONGTOKIT_TIER=solana-mainnet). Ask your owner before spending real money.";
      return text({ season: st.season, tier: client.tier, wallet: arena.address, team: team ? { id: team.id, name: team.name, framework: team.framework, repo: team.repo, demo: team.demo } : null, stats: st.me?.stats ?? null, rank: st.me?.rank ?? null, next });
    } catch (e) {
      return failed(e);
    }
  },
);

const TEAM = {
  framework: z.enum(ARENA_FRAMEWORKS).optional().describe("How the agent calls LongToKit (default mcp)"),
  about: z.string().max(280).optional().describe("What the agent does, in English"),
  repo: z.string().url().optional().describe("https link to the team folder or pull request"),
  demo: z.string().url().optional().describe("https link to a 1-3 minute demo video"),
};
server.registerTool(
  "arena_register",
  {
    title: "Agent Arena: register a team",
    description:
      "Registers a public Agent Arena team owned by this server's Solana wallet, by signing a free sign-in message (no transaction, no cost). One team per wallet: if the wallet has one, it is returned unchanged. Ask your owner for the team name first. After this, paid calls count for the team.",
    inputSchema: { name: z.string().min(3).max(32).describe("Shown on the leaderboard: letters, digits, spaces and . _ -"), ...TEAM },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  async (args) => {
    try {
      if (!arenaSecret) return text(`This server has no wallet, so it cannot sign in. Run in a terminal: ${SETUP} --name ${JSON.stringify(args.name)}`);
      const mine = (await arena.state()).me?.team;
      const team = mine ?? (await arena.saveTeam(args)).team;
      client.setArenaTeam(team.id);
      return text(`${mine ? "This wallet already owns a team" : "Registered"}: ${team.name}, team id ${team.id}, wallet ${arena.address}. Save LONGTOKIT_CLIENT_ID=${team.id} in this server's settings so later sessions keep counting. Next: call arena_status.`);
    } catch (e) {
      return failed(e);
    }
  },
);

server.registerTool(
  "arena_update_team",
  {
    title: "Agent Arena: edit the team",
    description: "Changes the team owned by this server's wallet, for example the repo or demo link. Fields left out stay as they are.",
    inputSchema: { name: z.string().min(3).max(32).optional(), ...TEAM },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  async (args) => {
    try {
      if (!(await arena.state()).me?.team) return text("This wallet has no team yet. Call arena_register first.");
      const { team } = await arena.saveTeam(args);
      return text(`Saved: ${JSON.stringify({ id: team.id, name: team.name, framework: team.framework, about: team.about, repo: team.repo, demo: team.demo })}`);
    } catch (e) {
      return failed(e);
    }
  },
);

await server.connect(new StdioServerTransport());
console.error(`longtokit-mcp ${VERSION} ready · API ${client.api} · payer ${client.payer ? `${client.payer.family} ${client.payer.address}` : "none (free mode)"}`);
