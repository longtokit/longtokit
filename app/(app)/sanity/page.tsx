"use client";
import { useEffect, useState } from "react";
import { Addr, Badge, NeedsDeploy, NextStep, Page, PageHead, fmt, usd } from "@/components/ui";
import Link from "next/link";
import { WatchButton } from "@/components/watch-button";
import { tokenHref } from "@/components/analysis";
import { useDeployment } from "@/components/deployment";
import { useI18n } from "@/components/i18n";
import { ago, useEthUsd, useTracked } from "@/components/hooks";
import { getJson } from "@/components/token-picker";
import { SEPOLIA } from "@/lib/chain";

export default function SanityPage() {
  const { L } = useI18n();
  const { deployment } = useDeployment();
  const { rows, loading } = useTracked();
  const eth = useEthUsd();
  const [market, setMarket] = useState<{ marketEthUsd: number | null; driftBps: number | null } | null>(null);
  useEffect(() => {
    getJson<typeof market>("/api/chainlink/health").then(setMarket).catch(() => {});
  }, []);
  const checked = rows.filter((r) => r.sanity);
  const diverged = checked.filter((r) => !r.sanity!.ok).length;

  return (
    <Page>
      <PageHead
        docs="https://docs.chain.link/data-feeds"
        eyebrow={L({ en: "03 · Chainlink Data Feeds", vi: "03 · Chainlink Data Feeds" })}
        title={L({ en: "Price check", vi: "Kiểm tra giá" })}
        sub={L({ en: "Every price is computed two independent ways. If CoinGecko's USD price and the pool price × Chainlink ETH/USD disagree by more than 3%, the contract refuses to use it.", vi: "Mỗi giá được tính theo hai cách độc lập. Nếu giá USD của CoinGecko và giá pool × Chainlink ETH/USD lệch nhau hơn 3%, hợp đồng từ chối dùng giá đó." })}
        action={<NextStep href="/airdrop" label="Next: fair airdrop" />}
      />
      <NeedsDeploy />
      <div className="grid g3 mt">
        <div className="card">
          <div className="muted">Chainlink ETH/USD (live feed)</div>
          <div className="big">{eth ? `$${fmt(eth.value, 2)}` : "…"}</div>
          <div className="muted">updated {eth ? ago(eth.updatedAt) : "…"} · <Addr a={SEPOLIA.ethUsdFeed} /></div>
        </div>
        <div className="card">
          <div className="muted">Consistent prices</div>
          <div className="big ok-t">{checked.length - diverged}</div>
          <div className="muted">within 3%</div>
        </div>
        <div className="card">
          <div className="muted">Rejected prices</div>
          <div className="big bad-t">{diverged}</div>
          <div className="muted">{market?.marketEthUsd ? `market ETH $${fmt(market.marketEthUsd, 0)} · feed drift ${fmt((market.driftBps ?? 0) / 100, 1)}%` : "gap above 3%"}</div>
        </div>
      </div>

      <div className="card tablecard mt-l">
        <div className="tc-head"><h3 style={{ margin: 0 }}>Two paths, one answer</h3>{deployment && <span className="muted">HybridSanityChecker <Addr a={deployment.HybridSanityChecker} /></span>}</div>
        <table className="table rh-table">
          <thead><tr><th>Token</th><th className="r">A · CoinGecko</th><th className="r">B · pool × Chainlink</th><th style={{ width: 220 }}>Gap</th><th>Verdict</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const s = r.sanity;
              const pct = s ? s.deviationBps / 100 : 0;
              return (
                <tr key={r.address}>
                  <td className="rh-main"><span className="row" style={{ gap: 8, flexWrap: "nowrap" }}><WatchButton address={r.address} symbol={r.symbol} /><Link className="rowlink" href={tokenHref("base", r.address)}><b>{r.symbol}</b></Link> {r.sample && <Badge kind="mute">demo</Badge>}</span></td>
                  <td className="r" data-label="A · CoinGecko">{s ? usd(s.reportedUsd) : "…"}</td>
                  <td className="r" data-label="B · pool × Chainlink">{s ? usd(s.impliedUsd) : "…"}</td>
                  <td className="rh-wide rh-last" data-label={L({ en: "Gap", vi: "Chênh lệch" })}>
                    {s && (
                      <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
                        <div className="meter" style={{ width: 120 }}>
                          <div style={{ width: `${Math.min(100, (pct / 10) * 100)}%`, background: s.ok ? "rgb(var(--ok))" : "rgb(var(--bad))" }} />
                        </div>
                        <b className={s.ok ? "ok-t" : "bad-t"}>{fmt(pct, 2)}%</b>
                      </div>
                    )}
                  </td>
                  <td data-label="Verdict">{s ? <Badge kind={s.ok ? "ok" : "bad"}>{s.ok ? "USE PRICE" : "REJECT"}</Badge> : s === null ? <Badge kind="mute">feed stale</Badge> : "…"}</td>
                </tr>
              );
            })}
            {!rows.length && (
              <tr className="empty"><td colSpan={5} className="muted" style={{ textAlign: "center", padding: 32 }}>{loading ? "Reading the contracts…" : <>No tokens yet. <a className="link" href="/oracle">Update the oracle first →</a></>}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Page>
  );
}
