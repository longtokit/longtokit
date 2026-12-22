"use client";
import { useEffect, useMemo, useState } from "react";
import { readJson } from "@/lib/read-json";
import { useI18n } from "./i18n";
import { parseTokenRef } from "@/core/networks";

export type TokenRef = { network: string; address: string; symbol?: string; sample?: boolean };
type Discovered = TokenRef & { liquidityUsd: number; volume24hUsd: number; poolAgeHours: number; poolName: string };
export type TokenLists = { live: boolean; presets: TokenRef[]; trending: Discovered[]; newPools: Discovered[]; samples: TokenRef[] };

export const NETWORKS = ["base", "eth", "arbitrum", "optimism"] as const;

const cacheByNet = new Map<string, Promise<TokenLists>>();
function loadLists(network: string) {
  if (!cacheByNet.has(network)) {
    cacheByNet.set(
      network,
      fetch(`/api/tokens?network=${network}`)
        .then((r) => r.json())
        .catch(() => ({ live: false, presets: [], trending: [], newPools: [], samples: [] })),
    );
  }
  return cacheByNet.get(network)!;
}

export function useTokenLists(network = "base") {
  const [lists, setLists] = useState<TokenLists | null>(null);
  useEffect(() => {
    let on = true;
    loadLists(network).then((l) => on && setLists(l));
    return () => {
      on = false;
    };
  }, [network]);
  return lists;
}

/** Default set of tokens for batch actions: live presets + top trending, or the samples offline. */
export function defaultTokens(l: TokenLists | null, n = 5): TokenRef[] {
  if (!l) return [];
  if (!l.live) return l.samples;
  const seen = new Set<string>();
  return [...l.presets, ...l.trending].filter((t) => !seen.has(t.address) && seen.add(t.address)).slice(0, n);
}

const fmtUsd = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}k` : `$${n.toFixed(0)}`);
const key = (t: TokenRef) => `${t.network}:${t.address}`;

export function TokenPicker({ value, onChange, label, network = "base" }: { value: TokenRef | null; onChange: (t: TokenRef) => void; label?: string; network?: string }) {
  const { t } = useI18n();
  const lists = useTokenLists(network);
  const [custom, setCustom] = useState("");
  const all = useMemo(() => (lists ? [...lists.presets, ...lists.trending, ...lists.newPools, ...lists.samples] : []), [lists]);

  useEffect(() => {
    if (!value && lists) {
      const first = defaultTokens(lists, 1)[0];
      if (first) onChange(first);
    }
  }, [lists, value, onChange]);

  const inList = value && all.some((t) => key(t) === key(value));
  const submit = () => {
    const ref = parseTokenRef(custom, network);
    if (ref) onChange(ref);
  };
  return (
    <div className="row" style={{ flexWrap: "nowrap" }}>
      <select
        className="input"
        value={value && inList ? key(value) : ""}
        onChange={(e) => {
          const t = all.find((s) => key(s) === e.target.value);
          if (t) onChange({ network: t.network, address: t.address, symbol: t.symbol, sample: t.sample });
        }}
        style={{ flex: "0 1 340px" }}
      >
        {!inList && <option value="">{value ? `${value.symbol ?? value.address.slice(0, 10)} (pasted)` : t("pick.loading")}</option>}
        {!!lists?.presets.length && (
          <optgroup label={t("pick.popular")}>
            {lists.presets.map((t) => <option key={key(t)} value={key(t)}>{t.symbol}</option>)}
          </optgroup>
        )}
        {!!lists?.trending.length && (
          <optgroup label={t("pick.trending")}>
            {lists.trending.map((t) => (
              <option key={key(t)} value={key(t)}>{t.symbol} · liq {fmtUsd(t.liquidityUsd)}</option>
            ))}
          </optgroup>
        )}
        {!!lists?.newPools.length && (
          <optgroup label={t("pick.new")}>
            {lists.newPools.map((t) => (
              <option key={key(t)} value={key(t)}>{t.symbol} · {t.poolAgeHours < 1 ? `${Math.round(t.poolAgeHours * 60)}m` : `${t.poolAgeHours.toFixed(0)}h`} old</option>
            ))}
          </optgroup>
        )}
        {!!lists?.samples.length && (
          <optgroup label={t("pick.demo")}>
            {lists.samples.map((t) => <option key={key(t)} value={key(t)}>{t.symbol} (demo)</option>)}
          </optgroup>
        )}
      </select>
      <input
        className="input"
        style={{ flex: 1 }}
        value={custom}
        onChange={(e) => setCustom(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && submit()}
        placeholder={t("pick.paste")}
      />
      <button className="btn" onClick={submit} disabled={!custom.trim()}>{label ?? t("pick.check")}</button>
    </div>
  );
}

export async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const j = await readJson<any>(r);
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j as T;
}

/** Back-compat helper used by batch pages. */
export function useSampleTokens(n = 5) {
  return defaultTokens(useTokenLists("base"), n);
}
