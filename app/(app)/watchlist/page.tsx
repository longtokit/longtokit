"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BellRing, Flame, Plus, RefreshCw, Star, Trash2 } from "lucide-react";
import { FlagChips, tokenHref, type Analysis } from "@/components/analysis";
import { getJson, useTokenLists } from "@/components/token-picker";
import { parseTokenRef } from "@/core/networks";
import { useI18n } from "@/components/i18n";
import { AlertsCard } from "@/components/solana-auth";
import { readWatchlist, useWatchlist, type WatchItem } from "@/components/watchlist";
import { Badge, Page, PageHead, RiskMeter, Verdict, usd, usdCompact, fmt, NetBadge } from "@/components/ui";

type Live = { a?: Analysis; err?: string };
type Tab = "all" | "base" | "solana";
const TABS: { id: Tab; label: { en: string; vi: string }; tag?: string }[] = [
  { id: "all", label: { en: "Current", vi: "Hiện tại" } },
  { id: "base", label: { en: "Base Mainnet", vi: "Base Mainnet" }, tag: "BASE" },
  { id: "solana", label: { en: "Solana Mainnet", vi: "Solana Mainnet" }, tag: "SOL" },
];

function diff(prev: WatchItem["last"], a: Analysis, lang: "vi" | "en"): string[] {
  if (!prev) return [];
  const out: string[] = [];
  if (prev.verdict !== a.risk.verdict) out.push(`${prev.verdict} → ${a.risk.verdict}`);
  if (Math.abs(prev.score - a.risk.score) >= 10) out.push(`${lang === "vi" ? "rủi ro" : "risk"} ${prev.score} → ${a.risk.score}`);
  const added = a.risk.flagNames.filter((f) => !prev.flags.includes(f));
  if (added.length) out.push(`+ ${added.join(", ")}`);
  if (prev.priceUsd > 0) {
    const ch = ((a.snapshot.priceUsd - prev.priceUsd) / prev.priceUsd) * 100;
    if (Math.abs(ch) >= 20) out.push(`${lang === "vi" ? "giá" : "price"} ${ch > 0 ? "+" : ""}${fmt(ch, 0)}%`);
  }
  return out;
}

export default function WatchlistPage() {
  const { t, lang, L } = useI18n();
  const wl = useWatchlist();
  const [tab, setTab] = useState<Tab>("all");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("tab");
    if (q === "base" || q === "solana") setTab(q);
  }, []);
  const pick = (k: Tab) => {
    setTab(k);
    const u = new URL(window.location.href);
    if (k === "all") u.searchParams.delete("tab");
    else u.searchParams.set("tab", k);
    window.history.replaceState(null, "", u.toString());
  };
  const count = (k: Tab) => (k === "all" ? wl.items.length : wl.items.filter((i) => i.network === k).length);
  const shown = tab === "all" ? wl.items : wl.items.filter((i) => i.network === tab);
  const [live, setLive] = useState<Record<string, Live>>({});
  const [prevSnapshot, setPrevSnapshot] = useState<Record<string, WatchItem["last"]>>({});

  // remember what the user saw last time BEFORE we overwrite it with fresh results
  useEffect(() => {
    setPrevSnapshot((p) => {
      const next = { ...p };
      wl.items.forEach((i) => {
        if (!(i.address in next)) next[i.address] = i.last;
      });
      return next;
    });
  }, [wl.items]);

  const [nonce, setNonce] = useState(0);
  const recheck = () => {
    setPrevSnapshot(Object.fromEntries(wl.items.map((i) => [i.address, i.last])));
    setLive({});
    setNonce((n) => n + 1);
  };
  const key = wl.items.map((i) => i.address).join(",") + "#" + nonce;
  const started = useRef(new Set<string>());
  useEffect(() => {
    // at most 3 checks in flight: "watch all 10" must not burst past CoinGecko's per-minute limit
    const queue = wl.items.filter((i) => !live[i.address] && !started.current.has(i.address + "#" + nonce));
    queue.forEach((i) => started.current.add(i.address + "#" + nonce));
    let alive = true;
    const worker = async () => {
      for (let i = queue.shift(); i && alive; i = queue.shift()) {
        const item = i;
        await getJson<Analysis>(`/api/ui/analyze/${item.network}/${item.address}`)
          .then((a) => {
            setLive((l) => ({ ...l, [item.address]: { a } }));
            wl.saveLast(item.address, { score: a.risk.score, verdict: a.risk.verdict, flags: a.risk.flagNames, priceUsd: a.snapshot.priceUsd, checkedAt: Date.now() }, a.snapshot.symbol);
          })
          .catch((e) => setLive((l) => ({ ...l, [item.address]: { err: e.message } })));
      }
    };
    void Promise.all([worker(), worker(), worker()]);
    return () => {
      alive = false;
      // not started yet: let the next run pick them up
      queue.forEach((i) => started.current.delete(i.address + "#" + nonce));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const changedCount = shown.filter((i) => {
    const a = live[i.address]?.a;
    return a && diff(prevSnapshot[i.address], a, lang).length > 0;
  }).length;

  return (
    <Page>
      <PageHead
        eyebrow={t("nav.watchlist")}
        title={t("wl.title")}
        sub={t("wl.sub")}
        action={wl.items.length > 0 && <button className="btn outline" onClick={recheck}><RefreshCw size={15} /> {t("wl.recheck")}</button>}
      />
      <div className="tabs mt" role="tablist" style={{ flexWrap: "wrap" }}>
        {TABS.map((x) => (
          <button key={x.id} role="tab" aria-selected={tab === x.id} className={`tab${tab === x.id ? " active" : ""}`} onClick={() => pick(x.id)}>
            {L(x.label)}
            <span className="tab-live" style={x.id === "solana" ? { color: "rgb(124 58 237)", background: "rgb(124 58 237 / .1)" } : x.id === "base" ? { color: "rgb(var(--brand))", background: "rgb(var(--brand) / .1)" } : { color: "rgb(var(--ink-2))", background: "rgb(var(--ink-2) / .1)" }}>
              {count(x.id)}
            </span>
          </button>
        ))}
      </div>
      {tab === "base" && (
        <p className="muted mt" style={{ fontSize: 13.5, marginBottom: 0 }}>
          {L({ en: "Tokens on Base (chain 8453): risk from CoinGecko onchain pools, holders and contract flags. Add a 0x… address.", vi: "Token trên Base (chain 8453): rủi ro tính từ pool onchain của CoinGecko, holder và cờ hợp đồng. Thêm bằng địa chỉ 0x…." })}
        </p>
      )}
      {tab === "solana" && (
        <p className="muted mt" style={{ fontSize: 13.5, marginBottom: 0 }}>
          {L({ en: "Tokens on Solana mainnet: adds mint/freeze authority, Token-2022 and the RugCheck/Jupiter second opinion. Sign in with Phantom to get Telegram alerts.", vi: "Token trên Solana mainnet: kiểm tra thêm mint/freeze authority, Token-2022 và ý kiến thứ hai RugCheck/Jupiter. Đăng nhập Phantom để nhận cảnh báo Telegram." })}
        </p>
      )}
      {tab !== "base" && <AlertsCard />}
      <AddToken only={tab === "all" ? undefined : tab} />
      {tab !== "all" && <TopTokens network={tab} />}
      {changedCount > 0 && (
        <div className="alert warn mt">
          <span className="row" style={{ gap: 8 }}><BellRing size={16} /> <b>{changedCount}</b> {t("wl.alerts")}</span>
        </div>
      )}
      <div className="card tablecard mt">
        <table className="table rh-table wl-table">
          <thead>
            <tr><th>Token</th><th className="r">{t("an.price")}</th><th>{t("radar.col.risk")}</th><th>{t("radar.col.why")}</th><th>{t("wl.changed")}</th><th></th></tr>
          </thead>
          <tbody>
            {shown.map((i) => {
              const l = live[i.address];
              const a = l?.a;
              const changes = a ? diff(prevSnapshot[i.address], a, lang) : [];
              return (
                <tr key={i.address} className={changes.length ? "changed" : ""}>
                  <td className="rh-main"><Link className="rowlink" href={tokenHref(i.network, i.address)}><b>{a?.snapshot.symbol ?? i.symbol}</b></Link><div className="row" style={{ gap: 6, flexWrap: "nowrap" }}><NetBadge network={i.network} /><span className="mono muted">{i.address.slice(0, 8)}…</span></div></td>
                  <td className="r" data-label={t("an.price")}>{a ? usd(a.snapshot.priceUsd) : "…"}</td>
                  <td className="wl-risk" data-label={t("radar.col.risk")}>{a ? <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}><RiskMeter score={a.risk.score} /> <b>{a.risk.score}</b> <Verdict v={a.risk.verdict} /></div> : l?.err ? <span className="bad-t">{l.err.slice(0, 60)}</span> : "…"}</td>
                  <td className="rh-wide" style={{ maxWidth: 280 }}>{a && <FlagChips flags={a.risk.flagNames} max={2} />}</td>
                  <td className="rh-wide" data-label={t("wl.changed")}>{a ? (changes.length ? <Badge kind="warn">{changes.join(" · ")}</Badge> : <span className="muted">{prevSnapshot[i.address] ? t("wl.same") : "–"}</span>) : ""}</td>
                  <td className="r wl-del"><button className="star" title={t("wl.remove")} onClick={() => wl.remove(i.address)}><Trash2 size={14} /></button></td>
                </tr>
              );
            })}
            {!shown.length && (
              <tr className="empty">
                <td colSpan={6} className="muted" style={{ textAlign: "center", padding: 32 }}>
                  {tab === "all" || !wl.items.length
                    ? t("wl.empty")
                    : L(tab === "base" ? { en: "No Base tokens on your list yet. Add one above.", vi: "Chưa có token Base nào. Thêm ở ô phía trên." } : { en: "No Solana tokens on your list yet. Add one above.", vi: "Chưa có token Solana nào. Thêm ở ô phía trên." })}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Page>
  );
}

function AddToken({ only }: { only?: "base" | "solana" }) {
  const { t, L } = useI18n();
  const wl = useWatchlist();
  const lists = useTokenLists("base");
  const solLists = useTokenLists("solana");
  const [v, setV] = useState("");
  const [msg, setMsg] = useState<{ kind: "bad" | "warn"; text: string } | null>(null);
  const add = (tk: { network: string; address: string; symbol?: string }) => {
    if (wl.has(tk.address)) return setMsg({ kind: "warn", text: t("wl.exists") });
    wl.toggle(tk);
    setMsg(null);
  };
  const submit = () => {
    const ref = parseTokenRef(v, only ?? "base");
    if (!ref) return setMsg({ kind: "bad", text: t("wl.invalid") });
    if (only && ref.network !== only)
      return setMsg({ kind: "bad", text: only === "base" ? L({ en: "That is not a Base address. Switch to the Solana Mainnet or Current tab.", vi: "Đây không phải địa chỉ Base. Chuyển sang tab Solana Mainnet hoặc Hiện tại." }) : L({ en: "That is not a Solana mint. Switch to the Base Mainnet or Current tab.", vi: "Đây không phải mint Solana. Chuyển sang tab Base Mainnet hoặc Hiện tại." }) });
    add(ref);
    setV("");
  };
  const pickFrom = (l: typeof lists) => (l ? [...l.presets, ...l.trending, ...l.newPools].filter((x, i, arr) => arr.findIndex((y) => y.address === x.address) === i).slice(0, 6) : []);
  const quick = only === "base" ? pickFrom(lists).slice(0, 8) : only === "solana" ? pickFrom(solLists).slice(0, 8) : [...pickFrom(lists), ...pickFrom(solLists)];
  const ph = only === "base" ? L({ en: "Paste a Base token address (0x…)", vi: "Dán địa chỉ token Base (0x…)" }) : only === "solana" ? L({ en: "Paste a Solana mint address", vi: "Dán địa chỉ mint Solana" }) : t("wl.addPh");
  return (
    <div className="card mt">
      <h3 style={{ margin: 0 }}>{t("wl.addTitle")}{only ? ` · ${only === "base" ? "Base" : "Solana"}` : ""}</h3>
      <div className="addrow mt">
        <input className="input" value={v} placeholder={ph} onChange={(e) => { setV(e.target.value); setMsg(null); }} onKeyDown={(e) => e.key === "Enter" && submit()} />
        <button className="btn" onClick={submit} disabled={!v.trim()}><Plus size={15} /> {t("wl.addBtn")}</button>
      </div>
      {msg && <div className={`alert ${msg.kind} mt`}>{msg.text}</div>}
      {quick.length > 0 && (
        <div className="row mt" style={{ gap: 6 }}>
          <span className="muted" style={{ marginRight: 4 }}>{t("wl.quick")}:</span>
          {quick.map((q) => {
            const on = wl.has(q.address);
            return (
              <button key={q.address} className={`chipbtn${on ? " on" : ""}`} disabled={on} onClick={() => add({ network: q.network, address: q.address, symbol: q.symbol })}>
                {on ? "★" : "+"} {q.symbol} <span className="muted" style={{ fontSize: 11 }}>{q.network === "solana" ? "SOL" : "Base"}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

type Top = { network: string; address: string; symbol: string; name: string; poolName: string; liquidityUsd: number; volume24hUsd: number; priceChange24hPct: number; poolAgeHours: number; priceUsd?: number };
type TopRes = { live: boolean; tokens: Top[]; source: string; updatedAt: number };

/** The 10 most traded real tokens on Base or Solana mainnet, straight from CoinGecko, one click to watch. */
function TopTokens({ network }: { network: "base" | "solana" }) {
  const { L } = useI18n();
  const wl = useWatchlist();
  const [r, setR] = useState<TopRes | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    setR(null);
    setErr("");
    getJson<TopRes>(`/api/tokens/top?network=${network}&n=10`).then(setR).catch((e) => setErr(e.message));
  }, [network]);
  const chain = network === "base" ? "Base" : "Solana";
  const missing = r?.tokens.filter((t) => !wl.has(t.address)) ?? [];
  const addAll = () => {
    const cur = readWatchlist();
    for (const t of r?.tokens ?? []) if (!cur.some((i) => i.address.toLowerCase() === t.address.toLowerCase())) wl.toggle({ network: t.network, address: t.address, symbol: t.symbol });
  };
  const age = (h: number) => (h < 48 ? `${Math.round(h)}h` : h < 24 * 60 ? `${Math.round(h / 24)}d` : `${Math.round(h / 24 / 30)}mo`);
  return (
    <div className="card mt">
      <div className="row between toptok-head" style={{ gap: 8, flexWrap: "wrap" }}>
        <div>
          <h3 style={{ margin: 0 }} className="row">
            <Flame size={16} /> {L({ en: `Top 10 real tokens on ${chain} Mainnet`, vi: `10 token thật trên ${chain} Mainnet` })}
          </h3>
          <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>
            {L({ en: "Most traded in the last 24h (CoinGecko onchain top pools). Stablecoins and wrapped majors are skipped.", vi: "Giao dịch nhiều nhất 24 giờ qua (top pool onchain của CoinGecko). Đã bỏ stablecoin và các đồng chính (SOL, WETH…)." })}
          </div>
        </div>
        {r?.live && r.tokens.length > 0 && (
          <button className="btn outline sm" disabled={!missing.length} onClick={addAll}>
            <Star size={14} /> {missing.length ? L({ en: `Watch all ${r.tokens.length}`, vi: `Theo dõi cả ${r.tokens.length}` }) : L({ en: "All on your list", vi: "Đã theo dõi đủ" })}
          </button>
        )}
      </div>
      {err && <div className="alert bad mt">{err}</div>}
      {!r && !err && <div className="muted mt" style={{ padding: "8px 0" }}>{L({ en: "Loading from CoinGecko…", vi: "Đang lấy dữ liệu từ CoinGecko…" })}</div>}
      {r && !r.live && <div className="alert warn mt">{L({ en: "COINGECKO_API_KEY is not set on the server: add it to .env to load real tokens.", vi: "Server chưa có COINGECKO_API_KEY: thêm vào .env để tải token thật." })}</div>}
      {r?.live && (
        <div style={{ overflowX: "auto" }}><table className="table mt toptok">
          <thead>
            <tr>
              <th>#</th><th>Token</th><th className="r">{L({ en: "Price", vi: "Giá" })}</th><th className="r">24h</th><th className="r">{L({ en: "Liquidity", vi: "Thanh khoản" })}</th><th className="r">{L({ en: "Volume 24h", vi: "KL 24h" })}</th><th className="r">{L({ en: "Pool age", vi: "Tuổi pool" })}</th><th></th>
            </tr>
          </thead>
          <tbody>
            {r.tokens.map((t, i) => {
              const on = wl.has(t.address);
              return (
                <tr key={t.address}>
                  <td className="muted" data-label="#">{i + 1}</td>
                  <td data-label="Token">
                    <Link className="rowlink" href={tokenHref(t.network, t.address)}><b>{t.symbol}</b></Link>
                    <div className="muted" style={{ fontSize: 12 }}>{t.name} · <span className="mono">{t.address.slice(0, 6)}…{t.address.slice(-4)}</span></div>
                  </td>
                  <td className="r" data-label={L({ en: "Price", vi: "Giá" })}>{t.priceUsd ? usd(t.priceUsd) : "–"}</td>
                  <td className="r" data-label="24h"><span className={t.priceChange24hPct >= 0 ? "ok-t" : "bad-t"}>{t.priceChange24hPct >= 0 ? "+" : ""}{fmt(t.priceChange24hPct, 1)}%</span></td>
                  <td className="r" data-label={L({ en: "Liquidity", vi: "Thanh khoản" })}>{usdCompact(t.liquidityUsd)}</td>
                  <td className="r" data-label={L({ en: "Volume 24h", vi: "KL 24h" })}>{usdCompact(t.volume24hUsd)}</td>
                  <td className="r" data-label={L({ en: "Pool age", vi: "Tuổi pool" })}>{age(t.poolAgeHours)}</td>
                  <td className="r">
                    <button className={`chipbtn${on ? " on" : ""}`} onClick={() => wl.toggle({ network: t.network, address: t.address, symbol: t.symbol })}>
                      {on ? "★ " + L({ en: "Watching", vi: "Đang theo dõi" }) : "☆ " + L({ en: "Watch", vi: "Theo dõi" })}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      )}
      {r?.live && (
        <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
          {L({ en: "Data provided by", vi: "Dữ liệu cung cấp bởi" })} <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko</a> · {L({ en: "updated", vi: "cập nhật" })} {new Date(r.updatedAt).toLocaleTimeString()} · {L({ en: "cached 10 min", vi: "lưu đệm 10 phút" })}
        </div>
      )}
    </div>
  );
}
