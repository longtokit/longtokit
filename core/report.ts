/**
 * ABI encoding of the CRE report consumed by LongToOracle.onReport().
 * Must match `LongToOracle.TokenUpdate`.
 */
import { encodeAbiParameters, parseAbiParameters } from "viem";
import type { TokenSnapshot, RiskResult } from "./risk";

export const TOKEN_UPDATE_ABI = parseAbiParameters(
  "(address token,uint256 priceUsdE8,uint256 priceNativeE18,uint256 liquidityUsd,uint256 volume24hUsd,uint16 riskScore,uint32 riskFlags,uint64 observedAt)[]",
);

export interface OnchainUpdate {
  token: `0x${string}`;
  priceUsdE8: bigint;
  priceNativeE18: bigint;
  liquidityUsd: bigint;
  volume24hUsd: bigint;
  riskScore: number;
  riskFlags: number;
  observedAt: bigint;
}

/** decimal float -> fixed-point bigint without going through 1e18-scaled floats (avoids precision loss). */
export function toFixed(value: number, decimals: number): bigint {
  if (!Number.isFinite(value) || value <= 0) return 0n;
  const [intPart, fracPart = ""] = value.toFixed(Math.min(decimals, 20)).split(".");
  const frac = (fracPart + "0".repeat(decimals)).slice(0, decimals);
  return BigInt(intPart) * 10n ** BigInt(decimals) + BigInt(frac || "0");
}

export function toOnchainUpdate(s: TokenSnapshot, r: RiskResult): OnchainUpdate {
  return {
    token: s.address as `0x${string}`,
    priceUsdE8: toFixed(s.priceUsd, 8),
    priceNativeE18: toFixed(s.priceNative, 18),
    liquidityUsd: BigInt(Math.floor(s.liquidityUsd)),
    volume24hUsd: BigInt(Math.floor(s.volume24hUsd)),
    riskScore: r.score,
    riskFlags: r.flags,
    observedAt: BigInt(s.observedAt),
  };
}

export function encodeReport(updates: OnchainUpdate[]): `0x${string}` {
  return encodeAbiParameters(TOKEN_UPDATE_ABI, [updates]);
}
