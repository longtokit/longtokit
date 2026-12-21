/**
 * Parse a Solana mint account (RPC `getAccountInfo` with `encoding: "jsonParsed"`) into the facts the
 * risk model needs. Pure TypeScript (no Node / browser APIs), shared with the CRE build.
 *
 * Classic SPL Token mints only have mint/freeze authority. Token-2022 mints can carry extensions that
 * change what a holder can do with their tokens:
 *   - transferFeeConfig   → a % of every transfer (incl. sells) is withheld
 *   - transferHook        → a custom program runs on every transfer and can make it fail
 *   - permanentDelegate   → one address can transfer or burn tokens out of ANY holder's account
 *   - defaultAccountState → new token accounts start frozen (buyers cannot move what they bought)
 */
export const SPL_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export interface SolanaMintFacts {
  program: "spl-token" | "spl-token-2022" | "unknown";
  decimals: number;
  supply: string; // raw integer string
  mintAuthority: string | null;
  freezeAuthority: string | null;
  extensions: string[];
  transferFeeBps: number | null;
  permanentDelegate: string | null;
  transferHookProgram: string | null;
  defaultFrozen: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

/** `res` is the JSON-RPC `result` of getAccountInfo (has `.value`). Returns null if the account is not a mint. */
export function parseMintAccount(res: Json): SolanaMintFacts | null {
  const v = res?.value;
  const parsed = v?.data?.parsed;
  if (!v || !parsed || parsed.type !== "mint") return null;
  const info = parsed.info ?? {};
  const owner = String(v.owner ?? "");
  const program = owner === TOKEN_2022_PROGRAM || v.data?.program === "spl-token-2022" ? "spl-token-2022" : owner === SPL_TOKEN_PROGRAM || v.data?.program === "spl-token" ? "spl-token" : "unknown";

  const exts: Json[] = Array.isArray(info.extensions) ? info.extensions : [];
  const find = (name: string) => exts.find((e) => e?.extension === name)?.state;

  const fee = find("transferFeeConfig");
  const feeBps = fee
    ? Math.max(Number(fee.newerTransferFee?.transferFeeBasisPoints ?? 0), Number(fee.olderTransferFee?.transferFeeBasisPoints ?? 0))
    : null;
  const delegate = find("permanentDelegate")?.delegate ?? null;
  const hook = find("transferHook")?.programId ?? null;
  const defaultState = find("defaultAccountState")?.accountState;

  return {
    program,
    decimals: Number(info.decimals ?? 0),
    supply: String(info.supply ?? "0"),
    mintAuthority: info.mintAuthority ?? null,
    freezeAuthority: info.freezeAuthority ?? null,
    extensions: exts.map((e) => String(e?.extension ?? "")).filter(Boolean),
    transferFeeBps: feeBps,
    permanentDelegate: delegate || null,
    transferHookProgram: hook || null,
    defaultFrozen: defaultState === "frozen",
  };
}

/** Share (0–100) of supply held by the 10 largest token accounts (RPC getTokenLargestAccounts). */
export function top10SharePct(largestRes: Json, supplyRaw: string): number | null {
  const accts: Json[] = largestRes?.value ?? [];
  const supply = Number(supplyRaw);
  if (!accts.length || !Number.isFinite(supply) || supply <= 0) return null;
  const top = accts.slice(0, 10).reduce((sum, a) => sum + Number(a?.amount ?? 0), 0);
  return Math.min(100, (top / supply) * 100);
}
