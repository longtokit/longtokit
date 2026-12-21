/**
 * LongToKit token policy for the Chainlink for Agents SVAs.
 *
 * Every swap the agent prepares MUST pass `assertSwapAllowed()` before it calls
 * POST /v1/operations/token-swap. Rules, in order:
 *   1. a token on the denylist (spam airdropped into our SVAs) is never bought, sold or approved
 *   2. with allowOnlySupported, both tokens must be in Chainlink's guardrail token list
 *      (GET /v1/guardrails/supported-tokens), the only tokens the USD send limit can price
 *
 * CLI:  npm run agent:policy                       → summary of SVAs, denylist, supported tokens
 *       npm run agent:policy -- base 0xTOKEN       → is this token allowed on Base?
 */
import policy from "./token-policy.json";

export type ChainName = keyof typeof policy.chains;
export type Verdict = { allowed: boolean; reason: string; symbol?: string };

const norm = (a: string) => a.trim().toLowerCase();

function chainOf(chain: string): { name: ChainName; selector: string } | null {
  const c = chain.toLowerCase();
  for (const [name, v] of Object.entries(policy.chains)) {
    if (name === c || v.chainSelector === chain || String(v.chainId) === chain) return { name: name as ChainName, selector: v.chainSelector };
  }
  return null;
}

/** Is this token allowed for the agent on this chain (name, chain selector or chain id)? */
export function checkToken(chain: string, token: string): Verdict {
  const c = chainOf(chain);
  if (!c) return { allowed: false, reason: `unknown chain "${chain}"` };
  const addr = norm(token);
  const denied = policy.denylist.find((d) => d.chain === c.name && norm(d.address) === addr);
  if (denied) return { allowed: false, reason: `denylisted: ${denied.reason}`, symbol: denied.symbol };
  const supported = policy.supportedTokens.find((t) => t.chainSelector === c.selector && norm(t.address) === addr);
  if (supported) return { allowed: true, reason: "Chainlink-supported token", symbol: supported.symbol };
  if (policy.allowOnlySupported) return { allowed: false, reason: "not in Chainlink's supported token list (allowOnlySupported)" };
  return { allowed: true, reason: "not denylisted (allowOnlySupported is off)" };
}

/** Throws if a swap touches a token the agent must not trade. */
export function assertSwapAllowed(params: { chain: string; tokenIn: string; tokenOut: string }): void {
  for (const side of ["tokenIn", "tokenOut"] as const) {
    const v = checkToken(params.chain, params[side]);
    if (!v.allowed) throw new Error(`Swap blocked by LongToKit token policy (${side} ${params[side]}${v.symbol ? ` ${v.symbol}` : ""}): ${v.reason}`);
  }
}

/** SVA address of the agent on a chain, from the policy file. */
export function svaOf(chain: string): string | null {
  const c = chainOf(chain);
  return c ? (policy.chains[c.name].sva ?? null) : null;
}

export const DENYLIST = policy.denylist;

// ---- CLI ----
if (typeof process !== "undefined" && Array.isArray(process.argv) && process.argv[1]?.endsWith("token-policy.ts")) {
  const [chain, token] = process.argv.slice(2);
  if (chain && token) {
    const v = checkToken(chain, token);
    console.log(`${v.allowed ? "✔ ALLOWED" : "✖ BLOCKED"} ${chain} ${token}${v.symbol ? ` (${v.symbol})` : ""}: ${v.reason}`);
    process.exit(v.allowed ? 0 : 1);
  }
  console.log(`\nLongToKit token policy (updated ${policy.updatedAt}) · agent ${policy.agentAddress}\n`);
  for (const [name, c] of Object.entries(policy.chains)) {
    const n = policy.supportedTokens.filter((t) => t.chainSelector === c.chainSelector).length;
    console.log(`  ${name.padEnd(9)} SVA ${c.sva ?? "(none)"}  · ${n} supported tokens`);
  }
  console.log(`\n  Denylist (${policy.denylist.length}):`);
  for (const d of policy.denylist) console.log(`    ✖ ${d.chain} ${d.symbol.padEnd(8)} ${d.address}`);
  console.log(`\n  allowOnlySupported: ${policy.allowOnlySupported}\n`);
}
