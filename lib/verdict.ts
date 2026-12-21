/** Shared buy/skip decision (server + client). */
export function decisionOf(a: { risk: { verdict: string }; sanity: { ok: boolean; applicable?: boolean } }) {
  return { buy: a.risk.verdict === "SAFE" && (a.sanity.ok || a.sanity.applicable === false) };
}
