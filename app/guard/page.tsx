"use client";
import { useState } from "react";
import { ArrowRightLeft } from "lucide-react";
import { Addr, Badge, NeedsDeploy, NextStep, Page, PageHead, RiskMeter, Timeline, useRunner } from "@/components/ui";
import Link from "next/link";
import { WatchButton } from "@/components/watch-button";
import { tokenHref } from "@/components/analysis";
import { useDeployment } from "@/components/deployment";
import { useI18n } from "@/components/i18n";
import { useTracked, type Tracked } from "@/components/hooks";
import { guardedSwap } from "@/lib/actions";

const REASON: Record<string, string> = {
  OK: "Passes every rule",
  BLOCKING_FLAG: "Honeypot flag",
  RISK_TOO_HIGH: "Risk score above 60",
  LOW_LIQUIDITY: "Liquidity under $50k",
  STALE_DATA: "Data older than 1 hour: update the oracle",
  NO_DATA: "Not on the oracle",
};

export default function GuardPage() {
  const { L } = useI18n();
  const { deployment } = useDeployment();
  const [tick, setTick] = useState(0);
  const { rows, loading } = useTracked(tick);
  const runner = useRunner();
  const [active, setActive] = useState<Tracked | null>(null);
  const [result, setResult] = useState<{ symbol: string; blocked: boolean; reason?: string } | null>(null);

  const trySwap = (t: Tracked) => {
    setActive(t);
    setResult(null);
    runner.run(async (w, p, step) => {
      const r = await guardedSwap(w, p, deployment!, t.address, step);
      setResult({ symbol: t.symbol, blocked: r.blocked, reason: r.blocked ? r.reason : undefined });
      setTick((x) => x + 1);
    });
  };

  const passed = rows.filter((r) => r.guard?.ok).length;
  return (
    <Page>
      <PageHead
        docs="https://docs.chain.link/cre"
        eyebrow={L({ en: "02 · Enforced onchain", vi: "02 · Thực thi onchain" })}
        title={L({ en: "RugGuard", vi: "RugGuard" })}
        sub={L({ en: "An agent's swap only goes through if the token passes the oracle's checks. Click Try swap on any token: safe ones go through, risky ones revert before any money moves.", vi: "Lệnh swap của agent chỉ đi qua nếu token vượt qua kiểm tra của oracle. Bấm Try swap ở bất kỳ token nào: token an toàn đi qua, token rủi ro bị chặn trước khi tiền di chuyển." })}
      />
      <NeedsDeploy />
      {deployment && (
        <div className="grid g3 mt">
          <div className="card"><div className="muted">Allowed</div><div className="big ok-t">{passed}</div></div>
          <div className="card"><div className="muted">Blocked</div><div className="big bad-t">{rows.length - passed}</div></div>
          <div className="card"><div className="muted">Policy</div><div style={{ fontSize: 14, marginTop: 6 }}>risk ≤ 60 · liquidity ≥ $50k · data ≤ 1h · no honeypot</div><div className="muted">Guard <Addr a={deployment.RugGuard} /></div></div>
        </div>
      )}

      {(runner.lines.length > 0 || result) && (
        <div className="card mt">
          <h3>Swap {active?.symbol} through RugGuard.guardedCall()</h3>
          <Timeline lines={runner.lines} busy={runner.busy} />
          {result && !runner.busy && (
            <div className={`alert ${result.blocked ? "bad" : "ok"} mt`}>
              <span>
                {result.blocked ? (
                  <><b>Blocked onchain.</b> The contract reverted with <code>{result.reason}</code>. The agent never touched the token.</>
                ) : (
                  <><b>Swap executed.</b> {result.symbol} passed every rule, so the guard forwarded the call to the DEX.</>
                )}
              </span>
              <NextStep href="/sanity" label="Next: price check" />
            </div>
          )}
        </div>
      )}

      <div className="card tablecard mt-l">
        <div className="tc-head"><h3 style={{ margin: 0 }}>Tokens the agent might buy</h3><span className="muted">live RugGuard.check()</span></div>
        <table className="table rh-table guard-table">
          <thead><tr><th>Token</th><th>Risk</th><th>Guard verdict</th><th>Why</th><th className="r"></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.address}>
                <td className="rh-main"><span className="row" style={{ gap: 8, flexWrap: "nowrap" }}><WatchButton address={r.address} symbol={r.symbol} /><Link className="rowlink" href={tokenHref("base", r.address)}><b>{r.symbol}</b></Link> {r.sample && <Badge kind="mute">demo</Badge>}</span></td>
                <td data-label={L({ en: "Risk", vi: "Rủi ro" })}><div className="row" style={{ gap: 8, flexWrap: "nowrap" }}><RiskMeter score={r.riskScore} /> {r.riskScore}</div></td>
                <td data-label={L({ en: "Guard verdict", vi: "Kết luận RugGuard" })}>{r.guard ? <Badge kind={r.guard.ok ? "ok" : "bad"}>{r.guard.ok ? "ALLOWED" : "BLOCKED"}</Badge> : "…"}</td>
                <td className="muted rh-wide guard-why" data-label={L({ en: "Why", vi: "Lý do" })}>{r.guard ? REASON[r.guard.reason] ?? r.guard.reason : ""}</td>
                <td className="r rh-act">
                  <button className={`btn sm ${r.guard?.ok ? "" : "outline"}`} disabled={runner.busy} onClick={() => trySwap(r)}>
                    <ArrowRightLeft size={14} /> Try swap
                  </button>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr className="empty"><td colSpan={5} className="muted" style={{ textAlign: "center", padding: 32 }}>{loading ? "Reading the contracts…" : <>No tokens yet. <a className="link" href="/oracle">Update the oracle first →</a></>}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Page>
  );
}
