"use client";
// Phantom sign-in (Sign-In With Solana) + server watchlist sync + Telegram alert settings.
import { useCallback, useEffect, useRef, useState } from "react";
import { readJson } from "@/lib/read-json";
import { base58 } from "@scure/base";
import { Bell, BellOff, Check, ExternalLink, LogOut, RefreshCw, Send, Wallet } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { WalletMenu } from "@/components/wallet-menu";
import { readWatchlist, replaceWatchlist, WATCHLIST_EVENT, type WatchItem } from "@/components/watchlist";

type Me = { address: string | null; store: "kv" | "file"; telegram: boolean };
type SolProvider = {
  isPhantom?: boolean;
  publicKey?: { toString(): string } | null;
  connect(): Promise<{ publicKey: { toString(): string } }>;
  disconnect?(): Promise<void>;
  signMessage(msg: Uint8Array, enc?: string): Promise<{ signature: Uint8Array } | Uint8Array>;
};
const EVT = "ltk-session";

function provider(): SolProvider | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { phantom?: { solana?: SolProvider }; solana?: SolProvider };
  return w.phantom?.solana ?? (w.solana?.isPhantom ? w.solana : null) ?? w.solana ?? null;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) }, credentials: "same-origin", cache: "no-store" });
  const j = await readJson(r);
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j as T;
}

export function useSolanaSession() {
  const [me, setMe] = useState<Me | null>(null);
  const refresh = useCallback(() => {
    api<Me>("/api/auth/me").then(setMe).catch(() => setMe({ address: null, store: "file", telegram: false }));
  }, []);
  useEffect(() => {
    refresh();
    window.addEventListener(EVT, refresh);
    return () => window.removeEventListener(EVT, refresh);
  }, [refresh]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signIn = useCallback(async () => {
    setError(null);
    const p = provider();
    if (!p) {
      window.open("https://phantom.com/download", "_blank", "noopener");
      setError("Phantom not found");
      return;
    }
    setBusy(true);
    try {
      const { publicKey } = await p.connect();
      const address = publicKey.toString();
      const { message } = await api<{ message: string }>(`/api/auth/nonce?address=${address}`);
      const signed = await p.signMessage(new TextEncoder().encode(message), "utf8");
      const sig = signed instanceof Uint8Array ? signed : signed.signature;
      await api("/api/auth/verify", { method: "POST", body: JSON.stringify({ address, message, signature: base58.encode(sig) }) });
      window.dispatchEvent(new Event(EVT));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);
  const signOut = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    await provider()?.disconnect?.().catch(() => undefined);
    window.dispatchEvent(new Event(EVT));
  }, []);
  return { me, address: me?.address ?? null, busy, error, signIn, signOut };
}

export const shortSol = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/** Compact topbar button. */
export function PhantomButton() {
  const { L } = useI18n();
  const s = useSolanaSession();
  if (s.address)
    return (
      <WalletMenu
        dot={<span className="sol-dot" />}
        label={shortSol(s.address)}
        address={s.address}
        wallet="Phantom"
        network="Solana"
        explorerUrl={`https://solscan.io/account/${s.address}`}
        onDisconnect={s.signOut}
      />
    );
  return (
    <button className="btn outline sm" onClick={s.signIn} disabled={s.busy} title={s.error ?? L({ en: "Sign in with a Solana wallet (Phantom) to sync your watchlist and get alerts", vi: "Đăng nhập bằng ví Solana (Phantom) để đồng bộ Watchlist và nhận cảnh báo" })}>
      <Wallet size={14} /> {s.busy ? "…" : "Phantom"}
    </button>
  );
}

/** Mounted once in the shell: merges the browser and server watchlists after sign-in, then keeps the server copy updated. */
export function WatchlistSync() {
  const { address } = useSolanaSession();
  const ready = useRef<string | null>(null);
  useEffect(() => {
    if (!address) {
      ready.current = null;
      return;
    }
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const push = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (ready.current === address) api("/api/me/watchlist", { method: "PUT", body: JSON.stringify({ items: readWatchlist() }) }).catch(() => undefined);
      }, 600);
    };
    api<{ items: WatchItem[] }>("/api/me/watchlist")
      .then(({ items }) => {
        if (stop) return;
        const local = readWatchlist();
        const merged = [...local];
        for (const it of items) if (!merged.some((m) => m.address === it.address)) merged.push(it);
        ready.current = address;
        if (merged.length !== local.length) replaceWatchlist(merged);
        push();
      })
      .catch(() => undefined);
    window.addEventListener(WATCHLIST_EVENT, push);
    return () => {
      stop = true;
      clearTimeout(timer);
      window.removeEventListener(WATCHLIST_EVENT, push);
    };
  }, [address]);
  return null;
}

type AlertView = {
  address: string;
  telegramConfigured: boolean;
  telegram: { name: string | null; linkedAt: number } | null;
  alerts: { enabled: boolean; scoreDelta: number };
  watching: number;
  lastCheckAt: number | null;
  pending: { code: string; url: string } | null;
  result?: { checked: number; changed: number; sent: boolean; rows: { symbol: string; verdict?: string; prev?: { verdict: string }; changed: boolean; error?: string }[] };
};

/** Watchlist page card: sign in, sync status, Telegram alerts. */
export function AlertsCard() {
  const { L, lang } = useI18n();
  const s = useSolanaSession();
  const [v, setV] = useState<AlertView | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (s.address) api<AlertView>("/api/me/alerts").then(setV).catch(() => setV(null));
    else setV(null);
  }, [s.address]);
  const act = async (action: string, extra?: object, okText?: string) => {
    setBusy(action);
    setMsg(null);
    try {
      const r = await api<AlertView>("/api/me/alerts", { method: "POST", body: JSON.stringify({ action, ...extra }) });
      setV(r);
      if (action === "check" && r.result) {
        setMsg({ ok: true, text: L({ en: `Checked ${r.result.checked} token(s), ${r.result.changed} changed${r.result.sent ? ", alert sent" : ""}.`, vi: `Đã kiểm tra ${r.result.checked} token, ${r.result.changed} thay đổi${r.result.sent ? ", đã gửi cảnh báo" : ""}.` }) });
      } else if (okText) setMsg({ ok: true, text: okText });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const when = (t: number) => new Date(t).toLocaleString(lang === "vi" ? "vi-VN" : "en-US", { dateStyle: "short", timeStyle: "short" });

  return (
    <div className="card alerts-card">
      <div className="row between" style={{ alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
            <Bell size={17} /> {L({ en: "Sync & alerts", vi: "Đồng bộ & cảnh báo" })}
          </h3>
          <div className="muted" style={{ fontSize: 13.5, marginTop: 4, maxWidth: 620 }}>
            {s.address
              ? L({ en: `Signed in as ${shortSol(s.address)}. Your watchlist is saved on the server and re-checked; you get a Telegram message when a verdict changes.`, vi: `Đã đăng nhập ${shortSol(s.address)}. Watchlist được lưu trên máy chủ và kiểm tra lại định kỳ; bạn nhận tin Telegram khi kết luận của token thay đổi.` })
              : L({ en: "Sign in with Phantom (a free message signature, no transaction) to keep your watchlist across devices and get alerts when a token's verdict changes.", vi: "Đăng nhập bằng Phantom (chỉ ký một tin nhắn, không có giao dịch, không mất phí) để giữ Watchlist trên mọi thiết bị và nhận cảnh báo khi kết luận của token thay đổi." })}
          </div>
        </div>
        {!s.address ? (
          <button className="btn" onClick={s.signIn} disabled={s.busy}>
            <Wallet size={15} /> {s.busy ? L({ en: "Waiting for Phantom…", vi: "Đang chờ Phantom…" }) : L({ en: "Sign in with Phantom", vi: "Đăng nhập bằng Phantom" })}
          </button>
        ) : (
          <button className="btn outline sm" onClick={s.signOut}>
            <LogOut size={14} /> {L({ en: "Sign out", vi: "Đăng xuất" })}
          </button>
        )}
      </div>
      {s.error && <div className="alert bad mt" style={{ fontSize: 13.5 }}>{s.error === "Phantom not found" ? L({ en: "Phantom is not installed: a download page was opened.", vi: "Chưa cài Phantom: đã mở trang tải về." }) : s.error}</div>}

      {s.address && v && (
        <div className="alerts-body mt">
          {!v.telegramConfigured ? (
            <div className="muted" style={{ fontSize: 13.5 }}>
              {L({ en: "Telegram alerts are off on this server (TELEGRAM_BOT_TOKEN not set). Sync still works.", vi: "Máy chủ chưa bật cảnh báo Telegram (chưa đặt TELEGRAM_BOT_TOKEN). Đồng bộ vẫn hoạt động." })}
            </div>
          ) : v.telegram ? (
            <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <span className="pill ok-t"><Check size={13} /> Telegram{v.telegram.name ? ` @${v.telegram.name}` : ""}</span>
              <span className="muted" style={{ fontSize: 13 }}>
                {L({ en: "Watching", vi: "Đang theo dõi" })} {v.watching} · {v.lastCheckAt ? `${L({ en: "last check", vi: "kiểm tra lần cuối" })} ${when(v.lastCheckAt)}` : L({ en: "not checked yet", vi: "chưa kiểm tra" })}
              </span>
              <span style={{ flex: 1 }} />
              <button className="btn outline sm" onClick={() => act("check")} disabled={!!busy}><RefreshCw size={13} className={busy === "check" ? "spin" : ""} /> {L({ en: "Check now", vi: "Kiểm tra ngay" })}</button>
              <button className="btn outline sm" onClick={() => act("test", undefined, L({ en: "Test message sent.", vi: "Đã gửi tin thử." }))} disabled={!!busy}><Send size={13} /> {L({ en: "Send test", vi: "Gửi thử" })}</button>
              <button className="btn outline sm" onClick={() => act("toggle", { enabled: !v.alerts.enabled })} disabled={!!busy}>
                {v.alerts.enabled ? <><BellOff size={13} /> {L({ en: "Pause", vi: "Tạm dừng" })}</> : <><Bell size={13} /> {L({ en: "Resume", vi: "Bật lại" })}</>}
              </button>
              <button className="btn ghost sm" onClick={() => act("unlink")} disabled={!!busy}>{L({ en: "Unlink", vi: "Huỷ liên kết" })}</button>
            </div>
          ) : v.pending ? (
            <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <span style={{ fontSize: 13.5 }}>{L({ en: "1. Open the bot and press Start. 2. Come back and confirm.", vi: "1. Mở bot và bấm Start. 2. Quay lại bấm xác nhận." })}</span>
              <a className="btn sm" href={v.pending.url} target="_blank" rel="noreferrer"><Send size={13} /> {L({ en: "Open Telegram", vi: "Mở Telegram" })} <ExternalLink size={12} /></a>
              <button className="btn outline sm" onClick={() => act("confirm", undefined, L({ en: "Telegram linked.", vi: "Đã liên kết Telegram." }))} disabled={!!busy}><Check size={13} /> {L({ en: "I pressed Start", vi: "Tôi đã bấm Start" })}</button>
            </div>
          ) : (
            <button className="btn sm" onClick={() => act("link")} disabled={!!busy}><Send size={13} /> {L({ en: "Connect Telegram", vi: "Kết nối Telegram" })}</button>
          )}
          {msg && <div className={`mt ${msg.ok ? "ok-t" : "bad-t"}`} style={{ fontSize: 13.5 }}>{msg.text}</div>}
          {v.result && v.result.rows.some((r) => r.changed) && (
            <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: 13.5 }}>
              {v.result.rows.filter((r) => r.changed).map((r) => (
                <li key={r.symbol}>{r.symbol}: {r.prev?.verdict} → <b>{r.verdict}</b></li>
              ))}
            </ul>
          )}
          {s.me?.store === "file" && (
            <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
              {L({ en: "Storage: local file (.data/). For a public deploy set KV_REST_API_URL / KV_REST_API_TOKEN.", vi: "Lưu trữ: file cục bộ (.data/). Khi deploy public, đặt KV_REST_API_URL / KV_REST_API_TOKEN." })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
