/**
 * Idea #6 — Hybrid price sanity check (offchain mirror of HybridSanityChecker.sol).
 *
 *   Path A: token USD price reported by CoinGecko
 *   Path B: token price in ETH from the pool  x  ETH/USD from the official Chainlink Data Feed
 *
 * If the two paths disagree by more than `maxDeviationBps`, the pool is likely manipulated,
 * the quote asset is depegging, or a data source is broken -> the agent should not trade.
 */
export interface SanityResult {
  reportedUsd: number;
  impliedUsd: number;
  chainlinkNativeUsd: number;
  deviationBps: number;
  ok: boolean;
}

export function sanityCheck(
  priceUsd: number,
  priceNative: number,
  chainlinkNativeUsd: number,
  maxDeviationBps = 300,
): SanityResult {
  const impliedUsd = priceNative * chainlinkNativeUsd;
  const deviationBps = impliedUsd > 0 ? Math.round((Math.abs(priceUsd - impliedUsd) / impliedUsd) * 10_000) : Number.MAX_SAFE_INTEGER;
  return { reportedUsd: priceUsd, impliedUsd, chainlinkNativeUsd, deviationBps, ok: deviationBps <= maxDeviationBps };
}
