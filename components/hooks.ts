"use client";
import { useEffect, useState } from "react";
import { useReadContract, useReadContracts } from "wagmi";
import { sepolia } from "wagmi/chains";
import type { Address } from "viem";
import { FEED_ABI, GUARD_ABI, ORACLE_ABI, SANITY_ABI, SEPOLIA } from "@/lib/chain";
import { decodeFlags } from "@/core/risk";
import { useDeployment } from "./deployment";

export type Tracked = {
  address: Address;
  symbol: string;
  sample: boolean;
  priceUsd: number;
  liquidityUsd: number;
  riskScore: number;
  flags: string[];
  observedAt: number;
  guard?: { ok: boolean; reason: string };
  sanity?: { reportedUsd: number; impliedUsd: number; deviationBps: number; ok: boolean } | null;
};

const metaCache = new Map<string, { symbol: string; sample: boolean }>();

/** Everything the contracts know right now: tokens on LongToOracle + RugGuard + HybridSanityChecker verdicts. */
export function useTracked(refreshKey = 0) {
  const { deployment: d } = useDeployment();
  const count = useReadContract({ chainId: sepolia.id, address: d?.LongToOracle, abi: ORACLE_ABI, functionName: "trackedCount", query: { enabled: !!d, refetchInterval: 20_000 } });
  const n = Math.min(Number(count.data ?? 0n), 30);
  const addrs = useReadContracts({
    contracts: Array.from({ length: n }, (_, i) => ({ chainId: sepolia.id, address: d?.LongToOracle, abi: ORACLE_ABI, functionName: "trackedTokens", args: [BigInt(i)] })),
    query: { enabled: !!d && n > 0 },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any);
  const tokens = (addrs.data ?? []).flatMap((r) => (r.status === "success" ? [r.result as Address] : []));
  const details = useReadContracts({
    contracts: tokens.flatMap((t) => [
      { chainId: sepolia.id, address: d?.LongToOracle, abi: ORACLE_ABI, functionName: "latest", args: [t] },
      { chainId: sepolia.id, address: d?.RugGuard, abi: GUARD_ABI, functionName: "check", args: [t] },
      { chainId: sepolia.id, address: d?.HybridSanityChecker, abi: SANITY_ABI, functionName: "check", args: [t] },
    ]),
    query: { enabled: !!d && tokens.length > 0, refetchInterval: 15_000 },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any);

  const [, force] = useState(0);
  useEffect(() => {
    const missing = tokens.filter((t) => !metaCache.has(t.toLowerCase()));
    if (!missing.length) return;
    fetch(`/api/ui/meta?addresses=${missing.join(",")}`)
      .then((r) => r.json())
      .then((m) => {
        Object.entries(m).forEach(([k, v]) => metaCache.set(k, v as { symbol: string; sample: boolean }));
        force((x) => x + 1);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokens.join(",")]);

  useEffect(() => {
    if (refreshKey) {
      count.refetch();
      addrs.refetch();
      details.refetch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  const rows: Tracked[] = tokens.map((t, i) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [u, g, s] = [details.data?.[i * 3], details.data?.[i * 3 + 1], details.data?.[i * 3 + 2]] as any[];
    const up = u?.status === "success" ? u.result : null;
    const meta = metaCache.get(t.toLowerCase());
    return {
      address: t,
      symbol: meta?.symbol ?? `${t.slice(0, 6)}…`,
      sample: meta?.sample ?? false,
      priceUsd: up ? Number(up.priceUsdE8) / 1e8 : 0,
      liquidityUsd: up ? Number(up.liquidityUsd) : 0,
      riskScore: up ? Number(up.riskScore) : 0,
      flags: up ? decodeFlags(Number(up.riskFlags)) : [],
      observedAt: up ? Number(up.observedAt) : 0,
      guard: g?.status === "success" ? { ok: g.result[0], reason: g.result[1] } : undefined,
      sanity:
        s?.status === "success"
          ? { reportedUsd: Number(s.result[0]) / 1e8, impliedUsd: Number(s.result[1]) / 1e8, deviationBps: Number(s.result[2]), ok: s.result[3] }
          : s
            ? null
            : undefined,
    };
  });
  return { rows, loading: !!d && (count.isLoading || addrs.isLoading || details.isLoading), deployed: !!d };
}

export function useEthUsd() {
  const feed = useReadContract({ chainId: sepolia.id, address: SEPOLIA.ethUsdFeed, abi: FEED_ABI, functionName: "latestRoundData", query: { refetchInterval: 30_000 } });
  return feed.data ? { value: Number(feed.data[1]) / 1e8, updatedAt: Number(feed.data[3]) } : null;
}

export const ago = (sec: number) => {
  if (!sec) return "never";
  const s = Math.max(0, Math.floor(Date.now() / 1000 - sec));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.floor(s / 60)}m ago` : `${Math.floor(s / 3600)}h ago`;
};
