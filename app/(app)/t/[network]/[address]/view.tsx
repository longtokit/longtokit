"use client";
import { useEffect, useMemo, useState } from "react";
import { useReadContract } from "wagmi";
import { sepolia } from "wagmi/chains";
import type { Address } from "viem";
import { Check, Copy, ExternalLink, Send } from "lucide-react";
import { isEvm, networkLabel, tokenExplorer } from "@/core/networks";
import { DecisionCard, RiskView, SanityView, WhyList, type Analysis } from "@/components/analysis";
import { getJson } from "@/components/token-picker";
import { useDeployment } from "@/components/deployment";
import { useI18n } from "@/components/i18n";
import { WatchButton } from "@/components/watch-button";
import { ago } from "@/components/hooks";
import { Addr, Badge, NetBadge, Page, usd } from "@/components/ui";
import { GUARD_ABI, txUrl } from "@/lib/chain";

type Point = { t: number; price: number; risk: number; flags: number; tx: string };

export default function TokenView({ network, address }: { network: string; address: string }) {
  const { t, L } = useI18n();
  const { deployment } = useDeployment();
  const [a, setA] = useState<Analysis | null>(null);
  const [err, setErr] = useState("");
  const [hist, setHist] = useState<Point[] | null>(null);
  const [copied, setCopied] = useState(false);
  const evm = isEvm(network);

  useEffect(() => {
    // opened from a challenge (e.g. Rug Hunter's "?src=rug-hunter"): /stats files this check under that contest
    let src = "";
    try {
      src = new URLSearchParams(window.location.search).get("src") ?? "";
    } catch {
      /* ignore */
    }
    const init = src === "rug-hunter" || src === "rug-duel" ? { headers: { "x-longtokit-contest": src } } : undefined;
    getJson<Analysis>(`/api/ui/analyze/${network}/${address}`, init).then(setA).catch((e) => setErr(e.message));
  }, [network, address]);
  useEffect(() => {
    if (!deployment || !evm) return;
    getJson<{ points: Point[] }>(`/api/ui/history?token=${address}&oracle=${deployment.LongToOracle}`)
      .then((h) => setHist(h.points))
      .catch(() => setHist([]));
  }, [address, deployment, evm]);

  const guard = useReadContract({
    chainId: sepolia.id,
    address: deployment?.RugGuard,
    abi: GUARD_ABI,
    functionName: "check",
    args: [address as Address],
    query: { enabled: !!deployment && evm },
  });

  const url = typeof window !== "undefined" ? window.location.href : "";
  const shareText = a ? `$${a.snapshot.symbol}: ${a.risk.verdict === "SAFE" && a.sanity.ok ? "✅ Safe to trade" : "⛔ Do not trade"} (risk ${a.risk.score}/100) · checked by LongToKit` : "";

  return (
    <Page>
      <div className="pagehead">
        <div>
          <div className="row" style={{ gap: 10, alignItems: "center" }}>
            <NetBadge network={network} />
            <a className="mono muted rowlink" href={tokenExplorer(network, address)} target="_blank" rel="noreferrer" style={{ fontSize: 13 }}>
              {address.slice(0, 10)}…{address.slice(-6)} <ExternalLink size={12} />
            </a>
          </div>
          <h1>{a ? `$${a.snapshot.symbol}` : "…"}</h1>
          <p className="sub muted">{t("tok.disclaimer")}</p>
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          <WatchButton network={network} address={address} symbol={a?.snapshot.symbol} size="md" />
          <button
            className="star"
            onClick={() => {
              navigator.clipboard?.writeText(url);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? t("tok.copied") : t("tok.copy")}
          </button>
          <a className="star" target="_blank" rel="noreferrer" href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(url)}`}>
            𝕏 {t("tok.share")}
          </a>
          <a className="star" target="_blank" rel="noreferrer" href={`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(shareText)}`}>
            <Send size={15} /> Telegram
          </a>
        </div>
      </div>

      {err && <div className="alert bad mt">{err}</div>}
      {!a && !err && <div className="muted mt">{t("an.analyzing")}</div>}
      {a && (
        <div className="stack mt">
          <DecisionCard a={a} link={false} />
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
            <div className="card"><div className="eyebrow" style={{ marginBottom: 12 }}>{t("an.riskTitle")}</div><RiskView a={a} /></div>
            <div className="card"><div className="eyebrow" style={{ marginBottom: 12 }}>{t("an.whyTitle")}</div><WhyList flags={a.risk.flagNames} /></div>
            <div className="card"><div className="eyebrow" style={{ marginBottom: 12 }}>{t("an.priceTitle")}</div><SanityView a={a} /></div>
          </div>

          {!evm && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>{L({ en: `On ${networkLabel(network)}`, vi: `Trên ${networkLabel(network)}` })}</h3>
              <p className="muted">
                {L({
                  en: `The verdict above combines live ${a.snapshot.dataSource === "coinmarketcap" ? "CoinMarketCap DEX" : "CoinGecko onchain"} data with the token's mint account read from Solana (mint/freeze authority, Token-2022 extensions). Onchain enforcement (RugGuard, oracle history) runs on EVM today; on Solana, call the LongToKit API before your Jupiter swap.`,
                  vi: `Kết luận phía trên kết hợp dữ liệu onchain của ${a.snapshot.dataSource === "coinmarketcap" ? "CoinMarketCap" : "CoinGecko"} với tài khoản mint của token đọc trực tiếp trên Solana (mint/freeze authority, extension Token-2022). Phần thực thi onchain (RugGuard, lịch sử oracle) hiện chạy trên EVM; trên Solana, hãy gọi API LongToKit trước khi swap qua Jupiter.`,
                })}
              </p>
              <div className="row mt">
                <a className="btn outline sm" href={tokenExplorer(network, address)} target="_blank" rel="noreferrer">Solscan <ExternalLink size={13} /></a>
                <a className="btn outline sm" href={`https://www.geckoterminal.com/${network}/tokens/${address}`} target="_blank" rel="noreferrer">GeckoTerminal <ExternalLink size={13} /></a>
              </div>
            </div>
          )}
          {evm && (
          <div className="grid" style={{ gridTemplateColumns: "minmax(0, 2fr) minmax(260px, 1fr)" }}>
            <div className="card">
              <div className="row between">
                <div>
                  <h3>{t("tok.history")}</h3>
                  <p className="muted">{t("tok.historySub")}</p>
                </div>
                {hist && hist.length > 0 && <Badge kind="info">{hist.length} {L({ en: hist.length === 1 ? "update" : "updates", vi: "lần cập nhật" })}</Badge>}
              </div>
              {hist === null ? <p className="muted mt">…</p> : hist.length === 0 ? <p className="muted mt">{t("tok.noHistory")}</p> : <History points={hist} />}
            </div>
            <div className="card">
              <h3>{t("tok.onchain")}</h3>
              {deployment ? (
                <table className="kv mt">
                  <tbody>
                    <tr>
                      <td>RugGuard.check()</td>
                      <td>{guard.data ? <Badge kind={guard.data[0] ? "ok" : "bad"}>{guard.data[0] ? "ALLOWED" : guard.data[1]}</Badge> : "…"}</td>
                    </tr>
                    <tr><td>RugGuard</td><td><Addr a={deployment.RugGuard} /></td></tr>
                    <tr><td>LongToOracle</td><td><Addr a={deployment.LongToOracle} /></td></tr>
                  </tbody>
                </table>
              ) : (
                <p className="muted mt">–</p>
              )}
              <p className="muted mt">
                {L({
                  en: "The verdict above is computed live. The onchain verdict is what an agent's swap will actually hit.",
                  vi: "Kết luận phía trên được tính trực tiếp. Kết luận onchain là thứ lệnh swap của agent sẽ thực sự gặp.",
                })}
              </p>
            </div>
          </div>
          )}
        </div>
      )}
    </Page>
  );
}

function History({ points }: { points: Point[] }) {
  const { lang } = useI18n();
  const W = 640;
  const H = 120;
  const path = useMemo(() => {
    if (points.length < 2) return { risk: "", price: "" };
    const t0 = points[0].t;
    const t1 = points[points.length - 1].t || t0 + 1;
    const pMax = Math.max(...points.map((p) => p.price));
    const pMin = Math.min(...points.map((p) => p.price));
    const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * W;
    const yr = (r: number) => H - (r / 100) * (H - 10) - 5;
    const yp = (p: number) => (pMax === pMin ? H / 2 : H - ((p - pMin) / (pMax - pMin)) * (H - 10) - 5);
    return {
      risk: points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${yr(p.risk).toFixed(1)}`).join(" "),
      price: points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${yp(p.price).toFixed(1)}`).join(" "),
    };
  }, [points]);
  const last = points[points.length - 1];
  const first = points[0];
  return (
    <>
      {points.length > 1 && (
        <svg className="spark mt" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-label="risk and price history">
          <path d={path.price} fill="none" stroke="rgb(55 91 210)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          <path d={path.risk} fill="none" stroke="rgb(217 45 58)" strokeWidth="2" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      <div className="row mt" style={{ gap: 18, fontSize: 13 }}>
        <span><span style={{ color: "rgb(55 91 210)" }}>━</span> {lang === "vi" ? "Giá" : "Price"}: {usd(first.price)} → <b>{usd(last.price)}</b></span>
        <span><span style={{ color: "rgb(217 45 58)" }}>╍</span> {lang === "vi" ? "Rủi ro" : "Risk"}: {first.risk} → <b>{last.risk}</b></span>
        <span className="muted">{lang === "vi" ? "Lần cuối" : "Last"}: {ago(last.t)} · <a className="link" href={txUrl(last.tx)} target="_blank" rel="noreferrer">tx ↗</a></span>
      </div>
    </>
  );
}
