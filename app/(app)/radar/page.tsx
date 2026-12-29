"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { FlagChips, tokenHref } from "@/components/analysis";
import { getJson } from "@/components/token-picker";
import { useI18n } from "@/components/i18n";
import { WatchButton } from "@/components/watch-button";
import { networkLabel } from "@/core/networks";
import { Badge, NetworkSwitch, Page, PageHead, RiskMeter, Verdict, usdCompact, fmt, useUiNetwork } from "@/components/ui";

type BatchMeta = { id: string; at: number; nextAt: number; size: number; scored: number; hours: number; perDay: number };
type Row = {
  src?: string;
  kind: "new" | "trending";
  network: string;
  address: string;
  symbol: string;
  poolName: string;
  ageHours: number;
  liquidityUsd: number;
  volume24hUsd: number;
  priceChange24hPct: number;
  score: number;
  verdict: string;
  flags: string[];
};

const age = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))}m` : h < 48 ? `${Math.round(h)}h` : `${Math.round(h / 24)}d`);

export default function RadarPage() {
  const { t, L } = useI18n();
  const [data, setData] = useState<{ rows: Row[]; updatedAt: number; note?: string; batch?: BatchMeta } | null>(null);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState<"all" | "new" | "trending">("all");
  const [loading, setLoading] = useState(false);
  const [network, setNetwork] = useUiNetwork();

  // the network can change while a slower request is still running: only the latest request may set the data
  const latest = useRef("");
  const load = () => {
    const want = network;
    latest.current = want;
    setLoading(true);
    getJson<{ rows: Row[]; updatedAt: number; note?: string; batch?: BatchMeta }>(`/api/ui/radar?network=${want}`)
      .then((d) => {
        if (latest.current !== want) return;
        setData(d);
        setErr("");
      })
      .catch((e) => { if (latest.current === want) setErr(e.message); })
      .finally(() => { if (latest.current === want) setLoading(false); });
  };
  useEffect(() => {
    setData(null);
    load();
    const id = setInterval(load, 120_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [network]);

  const rows = (data?.rows ?? []).filter((r) => filter === "all" || r.kind === filter).sort((a, b) => b.score - a.score);
  const all = data?.rows ?? [];
  const blocked = all.filter((r) => r.verdict === "BLOCK").length;
  const caution = all.filter((r) => r.verdict === "CAUTION").length;

  return (
    <Page>
      <PageHead
        docs="https://docs.coingecko.com"
        eyebrow={t("radar.eyebrow")}
        title={t("radar.title")}
        sub={t("radar.sub")}
        action={
          <>
          <NetworkSwitch value={network} onChange={setNetwork} />
          <button className="btn outline" onClick={load} disabled={loading}>
            <RefreshCw size={15} className={loading ? "spin" : ""} /> {data ? `${t("radar.updated")} ${new Date(data.updatedAt).toLocaleTimeString()}` : "…"}
          </button>
          </>
        }
      />
      <div className="grid g4 mt radar-stats">
        <div className="card"><div className="muted">{t("radar.scanned")}</div><div className="big">{all.length}</div></div>
        <div className="card"><div className="muted">{t("radar.blocked")}</div><div className="big bad-t">{blocked}</div><div className="muted">{all.length ? `${Math.round((blocked / all.length) * 100)}%` : ""}</div></div>
        <div className="card"><div className="muted">{t("radar.caution")}</div><div className="big warn-t">{caution}</div></div>
        <div className="card"><div className="muted">{t("radar.safe")}</div><div className="big ok-t">{all.length - blocked - caution}</div></div>
      </div>
      {err && <div className="alert bad mt">{err}</div>}
      {data?.note && <div className="alert info mt">{data.note}</div>}
      {data?.batch && (
        <div className="alert info mt">
          <span>
            <b>{L({ en: "Batch", vi: "Lượt quét" })} {data.batch.id.replace("T", " ")}:00 UTC</b> · {data.batch.scored}/{data.batch.size} tokens ·{" "}
            {L({ en: `refreshed every ${data.batch.hours} h (${data.batch.perDay} a day), next at`, vi: `cập nhật mỗi ${data.batch.hours} giờ (${data.batch.perDay} lần/ngày), lượt sau lúc` })}{" "}
            {`${new Date(data.batch.nextAt).toISOString().slice(11, 16)} UTC`}
          </span>
          <span className="muted">
            {L({ en: "The same tokens feed the challenges and the agent API", vi: "Cùng bộ token cho các challenge và API của agent" })} ·{" "}
            <a className="link" href={`/api/radar/batch?network=${network}`} target="_blank" rel="noreferrer">/api/radar/batch</a>
          </span>
        </div>
      )}

      <div className="card tablecard mt-l">
        <div className="tc-head">
          <div className="chips">
            {(["all", "new", "trending"] as const).map((f) => (
              <button key={f} className={`chipbtn${filter === f ? " on" : ""}`} onClick={() => setFilter(f)}>
                {f === "all" ? t("radar.all") : f === "new" ? t("radar.new") : t("radar.trending")}
              </button>
            ))}
          </div>
          <span className="muted">{networkLabel(network)} · {[...new Set(all.map((r) => (r.src === "coinmarketcap" ? "CoinMarketCap DEX" : "CoinGecko onchain")))].join(" + ") || "CoinGecko onchain"}</span>
        </div>
        <table className="table radar-table">
          <thead>
            <tr>
              <th style={{ width: 36 }}></th>
              <th>{t("radar.col.token")}</th>
              <th className="r">{t("radar.col.age")}</th>
              <th className="r">{t("radar.col.liq")}</th>
              <th>{t("radar.col.risk")}</th>
              <th>{t("radar.col.why")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              return (
                <tr key={r.address}>
                  <td className="c-watch">
                    <WatchButton network={r.network} address={r.address} symbol={r.symbol} />
                  </td>
                  <td className="c-token">
                    <Link className="rowlink" href={tokenHref(r.network, r.address)}><b>{r.symbol}</b></Link>{" "}
                    <Badge kind={r.kind === "new" ? "warn" : "info"}>{r.kind === "new" ? t("radar.new") : t("radar.trending")}</Badge>
                    <div className="muted" style={{ fontSize: 12 }}>{r.poolName} · {r.priceChange24hPct >= 0 ? "+" : ""}{fmt(r.priceChange24hPct, 0)}% 24h</div>
                  </td>
                  <td className="r c-age" data-label={t("radar.col.age")}>{age(r.ageHours)}</td>
                  <td className="r c-liq" data-label={t("radar.col.liq")}>{usdCompact(r.liquidityUsd)}</td>
                  <td className="c-risk"><div className="row" style={{ gap: 8, flexWrap: "nowrap" }}><RiskMeter score={r.score} /> <b>{r.score}</b> <Verdict v={r.verdict} /></div></td>
                  <td className="c-why" style={{ maxWidth: 320 }}><FlagChips flags={r.flags} max={2} /></td>
                </tr>
              );
            })}
            {!rows.length && <tr className="empty"><td colSpan={6} className="muted" style={{ textAlign: "center", padding: 32 }}>{loading ? t("radar.empty") : "–"}</td></tr>}
          </tbody>
        </table>
      </div>
    </Page>
  );
}
