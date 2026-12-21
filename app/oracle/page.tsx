"use client";
import { useState } from "react";
import type { Hex } from "viem";
import { RefreshCw } from "lucide-react";
import { Addr, Badge, NeedsDeploy, NextStep, Page, PageHead, RiskMeter, Timeline, usd, usdCompact, useRunner } from "@/components/ui";
import { defaultTokens, getJson, useTokenLists, type TokenRef } from "@/components/token-picker";
import { useDeployment } from "@/components/deployment";
import { useI18n } from "@/components/i18n";
import { ago, useTracked } from "@/components/hooks";
import { FlagChips, tokenHref } from "@/components/analysis";
import Link from "next/link";
import { WatchButton } from "@/components/watch-button";
import { pushReport } from "@/lib/actions";

type Payload = { payload: Hex; rows: { symbol: string; token: string }[]; failed: { token: string; error: string }[] };

export default function OraclePage() {
  const { L } = useI18n();
  const { deployment, save } = useDeployment();
  const lists = useTokenLists("base");
  const runner = useRunner();
  const [tick, setTick] = useState(0);
  const [done, setDone] = useState<Payload | null>(null);
  const { rows, loading } = useTracked(tick);

  // live presets + trending, plus two demo tokens (a honeypot and a manipulated price) so every rail has something to stop
  const demo = lists?.live ? lists.samples.filter((s) => s.symbol !== "GOODCAT") : [];
  const tokens: TokenRef[] = [...defaultTokens(lists, 5), ...demo].slice(0, 8);

  const update = () =>
    runner.run(async (w, p, step) => {
      step(`Fetching CoinGecko data for ${tokens.length} tokens and building the report…`);
      const r = await getJson<Payload>("/api/ui/report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tokens }) });
      step(`Report ready: ${r.rows.map((x) => x.symbol).join(", ")}`);
      await pushReport(w, p, deployment!, r.payload, step, save);
      setDone(r);
      setTick((t) => t + 1);
    });

  return (
    <Page>
      <PageHead
        docs="https://docs.chain.link/cre"
        eyebrow={L({ en: "01 · Chainlink CRE", vi: "01 · Chainlink CRE" })}
        title={L({ en: "Long-tail oracle", vi: "Oracle cho token long-tail" })}
        sub={L({ en: "One click fetches live CoinGecko data, scores every token and writes a CRE-format report through Chainlink's forwarder into LongToOracle on Sepolia.", vi: "Một cú bấm lấy dữ liệu CoinGecko trực tiếp, chấm điểm từng token và ghi report định dạng CRE qua forwarder của Chainlink vào LongToOracle trên Sepolia." })}
        action={
          <button className="btn lg" disabled={!deployment || runner.busy || !tokens.length} onClick={update}>
            <RefreshCw size={16} className={runner.busy ? "spin" : ""} /> {runner.busy ? "Updating…" : "Update oracle now"}
          </button>
        }
      />
      <NeedsDeploy />
      {tokens.length > 0 && (
        <div className="muted mt">
          Next update: {tokens.map((t) => t.symbol ?? t.address.slice(0, 8)).join(" · ")}
        </div>
      )}
      {(runner.lines.length > 0 || done) && (
        <div className="card mt">
          <Timeline lines={runner.lines} busy={runner.busy} />
          {done && !runner.busy && (
            <div className="alert ok mt">
              <span><b>Oracle updated.</b> {done.rows.length} tokens are now onchain.{done.failed.length ? ` ${done.failed.length} skipped (no CoinGecko data).` : ""}</span>
              <NextStep href="/guard" label="See what RugGuard blocks" />
            </div>
          )}
        </div>
      )}

      <div className="card tablecard mt-l">
        <div className="tc-head">
          <div>
            <h3 style={{ margin: 0 }}>On the oracle right now</h3>
            {deployment && <span className="muted">LongToOracle <Addr a={deployment.LongToOracle} /></span>}
          </div>
          <Badge kind={rows.length ? "ok" : "mute"}>{rows.length} tokens</Badge>
        </div>
        <table className="table rh-table">
          <thead>
            <tr><th>Token</th><th className="r">Price</th><th className="r">Liquidity</th><th>Risk</th><th>Flags</th><th className="r">Updated</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.address}>
                <td className="rh-main"><span className="row" style={{ gap: 8, flexWrap: "nowrap", alignItems: "flex-start" }}><WatchButton address={r.address} symbol={r.symbol} /><span><Link className="rowlink" href={tokenHref("base", r.address)}><b>{r.symbol}</b></Link> {r.sample && <Badge kind="mute">demo</Badge>}<div className="mono muted">{r.address.slice(0, 10)}…</div></span></span></td>
                <td className="r" data-label={L({ en: "Price", vi: "Giá" })}>{usd(r.priceUsd)}</td>
                <td className="r" data-label={L({ en: "Liquidity", vi: "Thanh khoản" })}>{usdCompact(r.liquidityUsd)}</td>
                <td data-label={L({ en: "Risk", vi: "Rủi ro" })}><div className="row" style={{ gap: 8, flexWrap: "nowrap" }}><RiskMeter score={r.riskScore} /> <b>{r.riskScore}</b></div></td>
                <td className="rh-wide" style={{ maxWidth: 300 }}><FlagChips flags={r.flags} max={2} /></td>
                <td className="r muted" data-label={L({ en: "Updated", vi: "Cập nhật" })}>{ago(r.observedAt)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr className="empty"><td colSpan={6} className="muted" style={{ textAlign: "center", padding: 32 }}>{loading ? "Reading the contract…" : "Empty. Click “Update oracle now”."}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Page>
  );
}
