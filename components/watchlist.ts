"use client";
import { useCallback, useEffect, useState } from "react";
import { normAddr } from "@/core/networks";

/** EVM keys are lowercase, Solana mints are case-sensitive. */
const same = (stored: string, a: string) => stored === a || (a.startsWith("0x") && stored === a.toLowerCase());

export type WatchItem = {
  network: string;
  address: string;
  symbol: string;
  addedAt: number;
  /** what we showed the user last time, to highlight changes */
  last?: { score: number; verdict: string; flags: string[]; priceUsd: number; checkedAt: number };
};

const KEY = "longtail.watchlist.v1";
const EVT = "longtail-watchlist";

function read(): WatchItem[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as WatchItem[];
  } catch {
    return [];
  }
}
function write(items: WatchItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
    window.dispatchEvent(new Event(EVT));
  } catch {
    /* ignore */
  }
}

/** Read / replace the whole list (used by the server sync). */
export const readWatchlist = read;
export const replaceWatchlist = write;
export const WATCHLIST_EVENT = EVT;

export function useWatchlist() {
  const [items, setItems] = useState<WatchItem[]>([]);
  useEffect(() => {
    const sync = () => setItems(read());
    sync();
    window.addEventListener(EVT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const has = useCallback((a: string) => items.some((i) => same(i.address, a)), [items]);
  const toggle = useCallback((t: { network: string; address: string; symbol?: string }) => {
    const cur = read();
    const a = normAddr(t.network, t.address);
    write(cur.some((i) => same(i.address, a)) ? cur.filter((i) => !same(i.address, a)) : [...cur, { network: t.network, address: a, symbol: t.symbol ?? a.slice(0, 8), addedAt: Date.now() }]);
  }, []);
  const remove = useCallback((a: string) => write(read().filter((i) => !same(i.address, a))), []);
  const saveLast = useCallback((a: string, last: WatchItem["last"], symbol?: string) => {
    write(read().map((i) => (same(i.address, a) ? { ...i, last, symbol: symbol ?? i.symbol } : i)));
  }, []);
  return { items, has, toggle, remove, saveLast };
}
