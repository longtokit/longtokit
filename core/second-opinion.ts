/**
 * Independent "second opinion" signals for Solana tokens (pure TypeScript, shared with the CRE build).
 *
 *   RugCheck  GET https://api.rugcheck.xyz/v1/tokens/{mint}/report/summary
 *             score_normalised 0-100 (higher = riskier), risks[] {name, level: danger|warn|info, value, description}, lpLockedPct
 *   Jupiter   GET https://api.jup.ag/tokens/v2/search?query={mint}
 *             isVerified, organicScore 0-100, organicScoreLabel, audit { isSus (only present when flagged), mintAuthorityDisabled, … }
 *
 * LongToKit keeps its own score; these sources add flags only on strong signals and are shown side by side,
 * so a disagreement is visible instead of silently averaged away.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

export interface RugcheckSummary {
  scoreNormalised: number | null;
  lpLockedPct: number | null;
  rugged: boolean;
  risks: { name: string; level: "danger" | "warn" | "info" | string; value?: string }[];
  dangerCount: number;
}
export interface JupiterSignal {
  isVerified: boolean | null;
  organicScore: number | null;
  organicScoreLabel: string | null;
  isSus: boolean;
  mintAuthorityDisabled: boolean | null;
  freezeAuthorityDisabled: boolean | null;
  topHoldersPercentage: number | null;
}
export interface SecondOpinion {
  rugcheck?: RugcheckSummary;
  jupiter?: JupiterSignal;
}

const numOrNull = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const boolOrNull = (v: unknown) => (typeof v === "boolean" ? v : null);

export function parseRugcheckSummary(j: Json): RugcheckSummary | null {
  if (!j || typeof j !== "object" || (j.score_normalised === undefined && !Array.isArray(j.risks))) return null;
  const risks = (Array.isArray(j.risks) ? j.risks : []).map((r: Json) => ({ name: String(r?.name ?? ""), level: String(r?.level ?? "info"), value: r?.value ? String(r.value) : undefined })).filter((r: { name: string }) => r.name);
  const order: Record<string, number> = { danger: 0, warn: 1, info: 2 };
  risks.sort((a: { level: string }, b: { level: string }) => (order[a.level] ?? 3) - (order[b.level] ?? 3));
  return {
    scoreNormalised: numOrNull(j.score_normalised),
    lpLockedPct: numOrNull(j.lpLockedPct),
    rugged: j.rugged === true,
    risks: risks.slice(0, 8),
    dangerCount: risks.filter((r: { level: string }) => r.level === "danger").length,
  };
}

/** `arr` is the /search response (array); picks the entry whose id equals the mint. */
export function parseJupiterToken(arr: Json, mint: string): JupiterSignal | null {
  const list: Json[] = Array.isArray(arr) ? arr : Array.isArray(arr?.tokens) ? arr.tokens : [];
  const t = list.find((x) => x?.id === mint || x?.address === mint);
  if (!t) return null;
  const a = t.audit ?? {};
  return {
    isVerified: boolOrNull(t.isVerified),
    organicScore: numOrNull(t.organicScore),
    organicScoreLabel: t.organicScoreLabel ? String(t.organicScoreLabel) : null,
    // Jupiter: isSus is only present when the token has been flagged
    isSus: "isSus" in a && a.isSus !== false,
    mintAuthorityDisabled: boolOrNull(a.mintAuthorityDisabled),
    freezeAuthorityDisabled: boolOrNull(a.freezeAuthorityDisabled),
    topHoldersPercentage: numOrNull(a.topHoldersPercentage),
  };
}

/** RugCheck bucket used to show agreement with LongToKit's verdict. */
export function rugcheckBucket(r: RugcheckSummary): "good" | "warn" | "danger" | "unknown" {
  if (r.rugged) return "danger";
  if (r.scoreNormalised === null) return r.dangerCount > 0 ? "danger" : "unknown";
  return r.scoreNormalised >= 60 || r.dangerCount > 0 ? "danger" : r.scoreNormalised > 30 ? "warn" : "good";
}
