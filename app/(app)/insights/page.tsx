"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Copy, RefreshCw, Share2 } from "lucide-react";
import { getJson } from "@/components/token-picker";
import { tokenHref } from "@/components/analysis";
import { useI18n } from "@/components/i18n";
import { Badge, Page, PageHead, fmt, usdCompact } from "@/components/ui";
import { dexLabel, type LaunchHealth } from "@/core/launch-health";

type Data = LaunchHealth & { pagesLoaded: number; source: string };
type Acc = { tracked: number; rows: { verdict: string; tracked: number; n1: number; rug1: number; n7: number; rug7: number }[]; rugRule: string } | null;

const mins = (m: number) => (m < 90 ? `${Math.round(m)}m` : m < 2880 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`);
const pct = (v: number) => `${fmt(v, v >= 10 ? 0 : 1)}%`;

function Bar({ value, kind }: { value: number; kind: "ok" | "bad" | "warn" }) {
  const color = kind === "ok" ? "rgb(var(--ok))" : kind === "bad" ? "rgb(var(--bad))" : "rgb(var(--warn))";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 120 }}>
      <div style={{ flex: 1, height: 6, borderRadius: 3, background: "rgb(var(--line))", overflow: "hidden" }}>
        <div style={{ width: `${Math.min(100, value)}%`, height: "100%", background: color }} />
      </div>
      <span style={{ fontVariantNumeric: "tabular-nums", minWidth: 40, textAlign: "right" }}>{pct(value)}</span>
    </div>
  );
}

export default function InsightsPage() {
  const { L } = useI18n();
  const [network, setNetwork] = useState<"solana" | "base">("solana");
  const [d, setD] = useState<Data | null>(null);
  const [acc, setAcc] = useState<Acc>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = () => {
    setLoading(true);
    getJson<Data>(`/api/ui/launch-health?network=${network}`)
      .then((x) => {
        setD(x);
        setErr("");
      })
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    setD(null);
    load();
    const id = setInterval(load, 300_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [network]);
  useEffect(() => {
    fetch("/api/stats")
      .then((r) => r.json())
      .then((j) => setAcc(j?.accuracy ?? null))
      .catch(() => setAcc(null));
  }, []);

  const site = typeof window !== "undefined" ? `${window.location.origin}/insights` : "";
  const shareText = d ? `${d.headline}\n\nLive study, data by @coingecko onchain API:` : "";
  const xUrl = `https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(site)}`;
  const o = d?.overall;

  return (
    <Page>
      <PageHead
        docs="https://docs.coingecko.com/reference/latest-pools-network"
        eyebrow={L({ en: "Insights · live study", vi: "Insights · nghiên cứu trực tiếp" })}
        title={L({ en: "Launch health: who survives the first hours?", vi: "Sức khoẻ token mới: ai sống qua vài giờ đầu?" })}
        sub={L({
          en: "Every new pool CoinGecko sees on the chain, grouped by launchpad. How many are too thin to exit, how many only let people buy, how many already dumped. Then: what our verdicts said, checked again 24h and 7 days later.",
          vi: "Mọi pool mới CoinGecko ghi nhận trên chain, nhóm theo launchpad. Bao nhiêu pool quá mỏng để thoát, bao nhiêu chỉ cho mua, bao nhiêu đã sập giá. Sau đó: kết luận của LongToKit được đo lại sau 24 giờ và 7 ngày.",
        })}
        action={
          <>
            <div className="chips">
              {(["solana", "base"] as const).map((n) => (
                <button key={n} className={`chipbtn${network === n ? " on" : ""}`} onClick={() => setNetwork(n)}>
                  {n === "solana" ? "Solana" : "Base"}
                </button>
              ))}
            </div>
            <button className="btn outline" onClick={load} disabled={loading}>
              <RefreshCw size={15} className={loading ? "spin" : ""} /> {d ? new Date(d.generatedAt).toLocaleTimeString() : "…"}
            </button>
          </>
        }
      />

      {err && <div className="alert bad mt">{err}</div>}

      {d && o && (
        <>
          <div className="card mt" style={{ borderLeft: "4px solid rgb(var(--brand))" }}>
            <div className="muted" style={{ textTransform: "uppercase", fontSize: 11.5, letterSpacing: ".08em" }}>{L({ en: "Today's finding", vi: "Phát hiện hôm nay" })}</div>
            <p style={{ fontSize: 18, lineHeight: 1.5, margin: "8px 0 14px", color: "rgb(var(--ink))" }}>{d.headline}</p>
            <div className="row">
              <a className="btn sm" href={xUrl} target="_blank" rel="noreferrer"><Share2 size={14} /> {L({ en: "Share on X", vi: "Chia sẻ lên X" })}</a>
              <a className="btn outline sm" href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(site)}`} target="_blank" rel="noreferrer">LinkedIn</a>
              <button
                className="btn outline sm"
                onClick={() => {
                  navigator.clipboard?.writeText(`${shareText} ${site}`).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  });
                }}
              >
                <Copy size={14} /> {copied ? L({ en: "Copied", vi: "Đã chép" }) : L({ en: "Copy", vi: "Chép" })}
              </button>
            </div>
          </div>

          <div className="grid g4 mt">
            <div className="card"><div className="muted">{L({ en: "New pools studied", vi: "Pool mới được xét" })}</div><div className="big">{d.sample}</div><div className="muted">{L({ en: "past", vi: "trong" })} {mins(d.windowMinutes)}</div></div>
            <div className="card"><div className="muted">{L({ en: "Look tradable", vi: "Có vẻ giao dịch được" })}</div><div className="big ok-t">{pct(o.healthyPct)}</div></div>
            <div className="card"><div className="muted">{L({ en: "Under $10k liquidity", vi: "Thanh khoản < $10k" })}</div><div className="big warn-t">{pct(o.thinPct)}</div><div className="muted">{L({ en: "median", vi: "trung vị" })} {usdCompact(o.medianLiquidityUsd)}</div></div>
            <div className="card"><div className="muted">{L({ en: "Buys but zero sells", vi: "Có mua, không ai bán" })}</div><div className="big bad-t">{pct(o.oneWayPct)}</div><div className="muted">{L({ en: "already −50% or worse", vi: "đã giảm ≥ 50%" })}: {pct(o.dumpedPct)}</div></div>
          </div>

          <div className="card tablecard mt-l">
            <div className="tc-head">
              <b>{L({ en: "By launchpad / DEX", vi: "Theo launchpad / DEX" })}</b>
              <span className="muted">{d.source} · {d.pagesLoaded}×20</span>
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>{L({ en: "Venue", vi: "Nơi ra mắt" })}</th>
                  <th className="r">{L({ en: "Pools", vi: "Pool" })}</th>
                  <th className="r">{L({ en: "Median liq.", vi: "Thanh khoản TV" })}</th>
                  <th>{L({ en: "Tradable", vi: "Giao dịch được" })}</th>
                  <th>{L({ en: "< $10k", vi: "< $10k" })}</th>
                  <th>{L({ en: "No sells", vi: "Không bán" })}</th>
                  <th>{L({ en: "Dumped", vi: "Sập giá" })}</th>
                </tr>
              </thead>
              <tbody>
                {d.groups.map((g) => (
                  <tr key={g.dex}>
                    <td><b>{g.label}</b><div className="muted" style={{ fontSize: 12 }}>{L({ en: "median age", vi: "tuổi TV" })} {mins(g.medianAgeMinutes)}</div></td>
                    <td className="r">{g.pools}</td>
                    <td className="r">{usdCompact(g.medianLiquidityUsd)}</td>
                    <td><Bar value={g.healthyPct} kind="ok" /></td>
                    <td><Bar value={g.thinPct} kind="warn" /></td>
                    <td><Bar value={g.oneWayPct} kind="bad" /></td>
                    <td><Bar value={g.dumpedPct} kind="bad" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {d.worst.length > 0 && (
            <div className="card tablecard mt-l">
              <div className="tc-head">
                <b>{L({ en: "Red flags right now", vi: "Cờ đỏ ngay lúc này" })}</b>
                <span className="muted">{L({ en: "open one for the full check", vi: "mở để xem kiểm tra đầy đủ" })}</span>
              </div>
              <table className="table">
                <tbody>
                  {d.worst.map((p) => (
                    <tr key={p.pool}>
                      <td><Link className="rowlink" href={tokenHref(d.network, p.baseAddress)}><b>{p.baseSymbol}</b></Link><div className="muted" style={{ fontSize: 12 }}>{p.name}</div></td>
                      <td className="muted">{dexLabel(p.dex)}</td>
                      <td className="r">{mins(p.ageMinutes)}</td>
                      <td className="r">{usdCompact(p.liquidityUsd)}</td>
                      <td className="r">{p.buys24h}/{p.sells24h}</td>
                      <td>
                        {p.oneWay && <Badge kind="bad">{L({ en: "no sells", vi: "không bán" })}</Badge>}{" "}
                        {p.dumped && <Badge kind="warn">{fmt(p.priceChangePct, 0)}%</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <div className="card mt-l">
        <h3>{L({ en: "Did our verdicts hold up? (24h / 7d)", vi: "Kết luận có đúng không? (24h / 7 ngày)" })}</h3>
        <p className="muted" style={{ marginBottom: 12 }}>
          {L({
            en: "Every token Rug Radar sees is stored with its first verdict and re-checked later. Rugged = liquidity fell by 90% or more, or the pool is gone.",
            vi: "Mỗi token Rug Radar thấy được lưu cùng kết luận đầu tiên và đo lại sau đó. Rug = thanh khoản giảm từ 90% trở lên, hoặc pool biến mất.",
          })}
        </p>
        {acc && acc.rows?.length ? (
          <table className="table">
            <thead>
              <tr><th>{L({ en: "First verdict", vi: "Kết luận đầu" })}</th><th className="r">{L({ en: "Tracked", vi: "Theo dõi" })}</th><th className="r">{L({ en: "Rugged in 24h", vi: "Rug sau 24h" })}</th><th className="r">{L({ en: "Rugged in 7d", vi: "Rug sau 7 ngày" })}</th></tr>
            </thead>
            <tbody>
              {acc.rows.map((r) => (
                <tr key={r.verdict}>
                  <td><b>{r.verdict}</b></td>
                  <td className="r">{r.tracked}</td>
                  <td className="r">{r.n1 ? `${r.rug1}/${r.n1} (${pct((r.rug1 / r.n1) * 100)})` : "–"}</td>
                  <td className="r">{r.n7 ? `${r.rug7}/${r.n7} (${pct((r.rug7 / r.n7) * 100)})` : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="muted">{L({ en: "Collecting: results appear 24 hours after the first scan.", vi: "Đang thu thập: kết quả xuất hiện 24 giờ sau lần quét đầu." })}</div>
        )}
        <div className="row mt"><Link className="btn outline sm" href="/stats">{L({ en: "Full stats", vi: "Số liệu đầy đủ" })}</Link><Link className="btn outline sm" href="/radar">Rug Radar</Link></div>
      </div>

      <p className="muted mt" style={{ fontSize: 12.5 }}>
        {L({ en: "Data provided by", vi: "Dữ liệu cung cấp bởi" })} {d?.source.startsWith("CoinMarketCap") ? <a href="https://coinmarketcap.com/api/" target="_blank" rel="noreferrer">CoinMarketCap</a> : <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko</a>} {L({ en: "onchain API", vi: "onchain API" })}
        {d ? ` · ${L({ en: "thresholds", vi: "ngưỡng" })}: < $${d.thresholds.thinLiquidityUsd.toLocaleString()} ${L({ en: "liquidity", vi: "thanh khoản" })}, ≥ ${d.thresholds.oneWayMinBuys} ${L({ en: "buys and 0 sells", vi: "lệnh mua và 0 lệnh bán" })}, ≤ ${d.thresholds.dumpPct}% ${L({ en: "price (1h)", vi: "giá (1h)" })}` : ""}.{" "}
        {L({ en: "Automated analysis, not financial advice.", vi: "Phân tích tự động, không phải lời khuyên tài chính." })}
      </p>
    </Page>
  );
}
