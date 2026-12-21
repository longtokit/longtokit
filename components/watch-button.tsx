"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Star, X } from "lucide-react";
import { useI18n } from "./i18n";
import { useWatchlist } from "./watchlist";

const TOAST_EVT = "longtail-watch-toast";
type ToastMsg = { symbol: string; added: boolean };

/**
 * One watch button for every place a token appears.
 *  - size "icon": star only (tables)
 *  - size "sm"/"md": star + label
 */
export function WatchButton({
  network = "base",
  address,
  symbol,
  size = "icon",
}: {
  network?: string;
  address: string;
  symbol?: string;
  size?: "icon" | "sm" | "md";
}) {
  const { t } = useI18n();
  const wl = useWatchlist();
  const on = wl.has(address);
  const label = on ? t("tok.watching") : t("tok.watch");
  return (
    <button
      type="button"
      className={`star${on ? " on" : ""}${size === "icon" ? " icon-only" : ""}${size === "sm" ? " sm" : ""}`}
      title={on ? t("wl.removeHint") : t("wl.addHint")}
      aria-pressed={on}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        wl.toggle({ network, address, symbol });
        window.dispatchEvent(new CustomEvent<ToastMsg>(TOAST_EVT, { detail: { symbol: symbol ?? address.slice(0, 8), added: !on } }));
      }}
    >
      <Star size={size === "md" ? 15 : 14} fill={on ? "currentColor" : "none"} />
      {size !== "icon" && label}
    </button>
  );
}

/** Small confirmation shown after any watch/unwatch, with a link to the list. Mounted once in Shell. */
export function WatchToast() {
  const { t } = useI18n();
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const on = (e: Event) => {
      setMsg((e as CustomEvent<ToastMsg>).detail);
      clearTimeout(timer);
      timer = setTimeout(() => setMsg(null), 3500);
    };
    window.addEventListener(TOAST_EVT, on);
    return () => {
      window.removeEventListener(TOAST_EVT, on);
      clearTimeout(timer);
    };
  }, []);
  if (!msg) return null;
  return (
    <div className="toast" role="status">
      <Star size={15} fill={msg.added ? "currentColor" : "none"} />
      <span>
        <b>{msg.symbol}</b> {msg.added ? t("wl.toastAdded") : t("wl.toastRemoved")}
      </span>
      {msg.added && (
        <Link href="/watchlist" className="toast-link" onClick={() => setMsg(null)}>
          {t("wl.view")}
        </Link>
      )}
      <button className="toast-x" onClick={() => setMsg(null)} aria-label="close"><X size={14} /></button>
    </div>
  );
}

/** Count bubble for the nav item. */
export function WatchCount() {
  const { items } = useWatchlist();
  if (!items.length) return null;
  return <span className="navcount">{items.length}</span>;
}
