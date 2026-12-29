/**
 * LongToKit — deterministic risk model for long-tail tokens.
 *
 * Pure TypeScript (no Node / browser APIs) so the exact same code runs:
 *   - inside the Chainlink CRE workflow (compiled to WASM, every DON node computes the same score)
 *   - in the x402 API server and the demo agent.
 *
 * Flags MUST stay in sync with RugGuard.sol `blockingFlags` usage.
 */

import type { SecondOpinion } from "./second-opinion";

export const RISK_FLAGS = {
  HONEYPOT: 1 << 0,
  LOW_LIQUIDITY: 1 << 1,
  WHALE_CONCENTRATION: 1 << 2,
  NEW_POOL: 1 << 3,
  MINT_AUTHORITY: 1 << 4,
  LOW_GT_SCORE: 1 << 5,
  NO_SELLS: 1 << 6,
  FEW_HOLDERS: 1 << 7,
  WASH_TRADING: 1 << 8,
  PRICE_CRASH: 1 << 9,
  HONEYPOT_UNKNOWN: 1 << 10,
  // ---- Solana (S1) ----
  FREEZE_AUTHORITY: 1 << 11,
  PERMANENT_DELEGATE: 1 << 12,
  TRANSFER_FEE_HIGH: 1 << 13,
  TRANSFER_HOOK: 1 << 14,
  DEFAULT_FROZEN: 1 << 15,
  // ---- second opinion (S4a) ----
  RUGCHECK_DANGER: 1 << 16,
  JUP_SUSPICIOUS: 1 << 17,
  NOT_VERIFIED_JUP: 1 << 18,
} as const;

export type RiskFlagName = keyof typeof RISK_FLAGS;

const WEIGHTS: Record<RiskFlagName, number> = {
  HONEYPOT: 70,
  NO_SELLS: 35,
  LOW_LIQUIDITY: 20,
  WHALE_CONCENTRATION: 15,
  MINT_AUTHORITY: 15,
  LOW_GT_SCORE: 15,
  PRICE_CRASH: 15,
  NEW_POOL: 10,
  FEW_HOLDERS: 10,
  WASH_TRADING: 10,
  HONEYPOT_UNKNOWN: 5,
  FREEZE_AUTHORITY: 40,
  PERMANENT_DELEGATE: 70,
  TRANSFER_FEE_HIGH: 35,
  TRANSFER_HOOK: 25,
  DEFAULT_FROZEN: 70,
  RUGCHECK_DANGER: 30,
  JUP_SUSPICIOUS: 40,
  NOT_VERIFIED_JUP: 5,
};

/** Normalised view of one token, built from CoinGecko onchain endpoints (see coingecko-parse.ts). */
export interface TokenSnapshot {
  network: string;
  address: string;
  symbol: string;
  priceUsd: number;
  /** token price in the network's native coin (ETH on Base/Ethereum) taken from the top pool */
  priceNative: number;
  liquidityUsd: number;
  volume24hUsd: number;
  priceChange24hPct: number;
  poolAgeHours: number;
  buys24h: number;
  sells24h: number;
  holderCount: number | null;
  top10HolderPct: number | null;
  gtScore: number | null;
  isHoneypot: "yes" | "no" | "unknown";
  mintAuthority: "yes" | "no" | "unknown";
  topPoolAddress: string;
  /** Solana: can the freeze authority freeze holders' accounts? */
  freezeAuthority?: "yes" | "no" | "unknown";
  /** Solana Token-2022 facts (read from the mint account), when available */
  token2022?: { extensions: string[]; transferFeeBps: number | null; permanentDelegate: boolean; transferHook: boolean; defaultFrozen: boolean };
  /** independent signals (RugCheck, Jupiter), when available */
  secondOpinion?: SecondOpinion;
  /** where mint/freeze authority came from */
  authoritySource?: "rpc" | "coingecko" | "coinmarketcap";
  /** provider of the market data in this snapshot */
  dataSource?: "coingecko" | "coinmarketcap" | "sample";
  /** true if the token is the base token of its top pool (affects trade direction) */
  tokenIsBase?: boolean;
  observedAt: number; // unix seconds
}

export interface RiskThresholds {
  minLiquidityUsd: number;
  maxTop10Pct: number;
  minPoolAgeHours: number;
  minGtScore: number;
  minHolders: number;
  maxVolumeToLiquidity: number;
  crashPct: number;
  /** Solana Token-2022: transfer fee at or above this (basis points) is flagged */
  maxTransferFeeBps: number;
}

export const DEFAULT_THRESHOLDS: RiskThresholds = {
  minLiquidityUsd: 50_000,
  maxTop10Pct: 50,
  minPoolAgeHours: 72,
  minGtScore: 40,
  minHolders: 200,
  maxVolumeToLiquidity: 10,
  crashPct: -50,
  maxTransferFeeBps: 500,
};

export interface RiskResult {
  score: number; // 0..100 (higher = riskier)
  flags: number; // bitmask
  flagNames: RiskFlagName[];
  verdict: "SAFE" | "CAUTION" | "BLOCK";
}

export function scoreRisk(s: TokenSnapshot, t: RiskThresholds = DEFAULT_THRESHOLDS): RiskResult {
  let flags = 0;
  const hit = (f: RiskFlagName, cond: boolean) => {
    if (cond) flags |= RISK_FLAGS[f];
  };

  hit("HONEYPOT", s.isHoneypot === "yes");
  // EVM-style honeypot checks do not exist on Solana (the equivalent risk is freeze authority, below)
  hit("HONEYPOT_UNKNOWN", s.isHoneypot === "unknown" && s.network !== "solana");
  hit("LOW_LIQUIDITY", s.liquidityUsd < t.minLiquidityUsd);
  hit("WHALE_CONCENTRATION", s.top10HolderPct !== null && s.top10HolderPct > t.maxTop10Pct);
  hit("NEW_POOL", s.poolAgeHours < t.minPoolAgeHours);
  hit("MINT_AUTHORITY", s.mintAuthority === "yes");
  hit("LOW_GT_SCORE", s.gtScore !== null && s.gtScore < t.minGtScore);
  // many buyers but nobody can sell = classic honeypot signature
  hit("NO_SELLS", s.buys24h >= 20 && s.sells24h === 0);
  hit("FEW_HOLDERS", s.holderCount !== null && s.holderCount < t.minHolders);
  hit("WASH_TRADING", s.liquidityUsd > 0 && s.volume24hUsd / s.liquidityUsd > t.maxVolumeToLiquidity);
  hit("PRICE_CRASH", s.priceChange24hPct <= t.crashPct);
  // Solana: freeze authority = the issuer can freeze buyers' accounts (the Solana equivalent of a honeypot switch)
  hit("FREEZE_AUTHORITY", s.freezeAuthority === "yes");
  const t22 = s.token2022;
  hit("PERMANENT_DELEGATE", !!t22?.permanentDelegate);
  hit("TRANSFER_FEE_HIGH", t22?.transferFeeBps != null && t22.transferFeeBps >= t.maxTransferFeeBps);
  hit("TRANSFER_HOOK", !!t22?.transferHook);
  hit("DEFAULT_FROZEN", !!t22?.defaultFrozen);
  // second opinion: only strong signals become flags (the rest is shown side by side)
  const rc = s.secondOpinion?.rugcheck;
  hit("RUGCHECK_DANGER", !!rc && (rc.rugged || (rc.scoreNormalised !== null && rc.scoreNormalised >= 80)));
  const jup = s.secondOpinion?.jupiter;
  hit("JUP_SUSPICIOUS", !!jup?.isSus);
  hit("NOT_VERIFIED_JUP", jup?.isVerified === false);

  let score = 0;
  const flagNames: RiskFlagName[] = [];
  (Object.keys(RISK_FLAGS) as RiskFlagName[]).forEach((name) => {
    if (flags & RISK_FLAGS[name]) {
      score += WEIGHTS[name];
      flagNames.push(name);
    }
  });
  score = Math.min(100, score);

  const hardBlock = (flags & (RISK_FLAGS.HONEYPOT | RISK_FLAGS.NO_SELLS | RISK_FLAGS.PERMANENT_DELEGATE | RISK_FLAGS.DEFAULT_FROZEN)) !== 0;
  // A fresh pool with thin liquidity is never "SAFE", whatever the other signals say:
  // most rugs on Solana launchpads happen exactly in this window (first 72h, < $50k liquidity).
  const freshAndThin = (flags & RISK_FLAGS.NEW_POOL) !== 0 && (flags & RISK_FLAGS.LOW_LIQUIDITY) !== 0;
  const verdict = hardBlock || score > 60 ? "BLOCK" : score > 30 || freshAndThin ? "CAUTION" : "SAFE";
  return { score, flags, flagNames, verdict };
}

export function decodeFlags(flags: number): RiskFlagName[] {
  return (Object.keys(RISK_FLAGS) as RiskFlagName[]).filter((n) => (flags & RISK_FLAGS[n]) !== 0);
}
