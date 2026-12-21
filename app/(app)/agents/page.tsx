"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, ExternalLink, Lock, Plus, RefreshCw, ShieldCheck, ShieldX, Unlock, X } from "lucide-react";
import { Badge, Page, PageHead, short } from "@/components/ui";
import { useI18n } from "@/components/i18n";
import { getJson } from "@/components/token-picker";
import { checkToken, type Verdict } from "@/agent/chainlink/token-policy";

type Status = {
  source: "live" | "snapshot";
  liveError: string | null;
  checkedAt: string;
  agent: { name: string; address: string; agentId: string; organizationId: string; linkedAt: string };
  guardrails: {
    linked: boolean;
    execution_mode: string;
    restricted: boolean;
    direct_operations_allowed: boolean;
    capabilities: { swap: boolean; transfer: boolean; bridge: boolean; aave: boolean };
    spend: { max_usd_per_tx: string; max_usd_per_day: string };
  };
  wallets: { chain: string; chainSelector: string; address: string; createdAt: string; explorer: string | null; owner: string | null; ownerOk: boolean | null; usdc: number | null }[];
  feeUsdc: number | null;
  policy: { denylist: { chain: string; address: string; symbol: string; reason: string }[]; allowOnlySupported: boolean; supportedCounts: Record<string, number>; updatedAt: string };
};

const FOR_AGENTS_DOCS = "https://docs.chain.link/resources/chainlink-for-agents";
const PLATFORM = "https://app.chain.link/cre/agents";

export default function AgentsPage() {
  const { L, lang } = useI18n();
  const [s, setS] = useState<Status | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => {
    setBusy(true);
    getJson<Status>("/api/agent/status")
      .then((x) => {
        setS(x);
        setErr(null);
      })
      .catch((e) => setErr(String(e)))
      .finally(() => setBusy(false));
  };
  useEffect(load, []);
  const when = (iso: string) => new Date(iso).toLocaleString(lang === "vi" ? "vi-VN" : "en-US", { dateStyle: "medium", timeStyle: "short" });

  return (
    <Page>
      <PageHead
        eyebrow="Agents · EVM"
        title="Chainlink for Agents"
        sub={L({
          en: "LongToKit's trading agent is linked to Chainlink for Agents. Chainlink enforces guardrails on its smart wallets; LongToKit decides which tokens are safe to touch.",
          vi: "Agent giao dịch của LongToKit đã liên kết với Chainlink for Agents. Chainlink áp guardrails lên các ví thông minh của agent; LongToKit quyết định token nào an toàn để chạm vào.",
        })}
        docs={FOR_AGENTS_DOCS}
        action={
          <a className="btn" href={PLATFORM} target="_blank" rel="noreferrer">
            <Plus size={15} /> Link Agent
          </a>
        }
      />

      {err && <div className="alert bad mt">{err}</div>}
      {!s && !err && <div className="muted mt">{L({ en: "Loading agent status…", vi: "Đang tải trạng thái agent…" })}</div>}

      {s && (
        <>
          <div className="agent-grid mt">
            <AgentCard s={s} when={when} />
            <div className="card brakes">
              <h3 style={{ marginTop: 0 }}>{L({ en: "Two brakes on every trade", vi: "Hai lớp phanh cho mỗi giao dịch" })}</h3>
              <ol className="brake-list">
                <li>
                  <b>LongToKit</b>
                  <span>{L({ en: "CoinGecko onchain data → risk score. BLOCK / CAUTION tokens never reach the swap.", vi: "Dữ liệu onchain CoinGecko → điểm rủi ro. Token BLOCK / CAUTION không bao giờ được đem đi swap." })}</span>
                </li>
                <li>
                  <b>{L({ en: "Token policy", vi: "Chính sách token" })}</b>
                  <span>{L({ en: "Spam airdrops are denylisted; only Chainlink-supported tokens may be swapped.", vi: "Token rác bị chặn; chỉ swap token Chainlink hỗ trợ." })}</span>
                </li>
                <li>
                  <b>Chainlink guardrails</b>
                  <span>{L({ en: "Only the enabled operations, within the USD limits, from the agent's SVAs, checked again right before the onchain write.", vi: "Chỉ các thao tác được bật, trong hạn mức USD, từ SVA của agent, kiểm tra lại ngay trước khi ghi onchain." })}</span>
                </li>
              </ol>
              <div className="row" style={{ marginTop: 14 }}>
                <Link href="/radar" className="btn outline sm">{L({ en: "Open Rug Radar", vi: "Mở Rug Radar" })}</Link>
                <a href={PLATFORM} target="_blank" rel="noreferrer" className="btn outline sm">
                  {L({ en: "Edit guardrails", vi: "Sửa guardrails" })} <ExternalLink size={13} />
                </a>
              </div>
            </div>
          </div>

          <div className="card mt tablecard">
            <div className="tc-head">
              <div>
                <h3 style={{ margin: 0 }}>{L({ en: "Smart wallets (SVA)", vi: "Ví thông minh (SVA)" })}</h3>
                <div className="muted" style={{ fontSize: 13.5 }}>
                  {L({ en: "Guardrails apply to these wallets. The owner is read onchain and must be the agent.", vi: "Guardrails áp lên các ví này. Chủ ví được đọc trực tiếp trên chain và phải là agent." })}
                </div>
              </div>
              <button className="btn outline sm" onClick={load} disabled={busy}>
                <RefreshCw size={14} className={busy ? "spin" : ""} /> {L({ en: "Refresh", vi: "Làm mới" })}
              </button>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table className="table rh-table">
                <thead>
                  <tr>
                    <th>{L({ en: "Network", vi: "Mạng" })}</th>
                    <th>SVA</th>
                    <th>{L({ en: "Owner", vi: "Chủ ví" })}</th>
                    <th className="r">USDC</th>
                    <th>{L({ en: "Created", vi: "Tạo lúc" })}</th>
                  </tr>
                </thead>
                <tbody>
                  {s.wallets.map((w) => (
                    <tr key={w.address}>
                      <td className="rh-main"><b>{w.chain}</b><div className="mono muted" style={{ fontSize: 12 }}>{w.chainSelector}</div></td>
                      <td className="mono" data-label="SVA">
                        {w.explorer ? <a href={w.explorer} target="_blank" rel="noreferrer" className="rowlink">{short(w.address, 8)} <ExternalLink size={12} /></a> : short(w.address, 8)}
                      </td>
                      <td data-label={L({ en: "Owner", vi: "Chủ ví" })}>
                        {w.ownerOk === true && <Badge kind="ok"><Check size={12} /> {L({ en: "agent", vi: "agent" })}</Badge>}
                        {w.ownerOk === false && <Badge kind="bad">{short(w.owner ?? "")}</Badge>}
                        {w.ownerOk === null && <span className="muted">{L({ en: "not checked", vi: "chưa kiểm tra" })}</span>}
                      </td>
                      <td className="r mono" data-label="USDC">{w.usdc === null ? "–" : w.usdc.toFixed(2)}</td>
                      <td className="muted" data-label={L({ en: "Created", vi: "Tạo lúc" })}>{new Date(w.createdAt).toLocaleDateString(lang === "vi" ? "vi-VN" : "en-US")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="agent-grid mt">
            <div className="card tablecard">
              <div className="tc-head">
                <div>
                  <h3 style={{ margin: 0 }}>{L({ en: "Blocked tokens", vi: "Token bị chặn" })}</h3>
                  <div className="muted" style={{ fontSize: 13.5 }}>
                    {L({ en: "Unsolicited airdrops found in the SVAs. Never sold, approved or claimed.", vi: "Token rác bị gửi vào SVA. Không bao giờ bán, approve hay claim." })}
                  </div>
                </div>
                <Badge kind="bad">{s.policy.denylist.length}</Badge>
              </div>
              <table className="table">
                <tbody>
                  {s.policy.denylist.map((d) => (
                    <tr key={d.address}>
                      <td style={{ width: 28 }}><ShieldX size={16} style={{ color: "rgb(var(--bad))" }} /></td>
                      <td><b>{d.symbol}</b> <span className="muted">· {d.chain}</span><div className="mono muted" style={{ fontSize: 12 }}>{d.address}</div></td>
                      <td className="muted" style={{ fontSize: 13 }}>{d.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TokenChecker counts={s.policy.supportedCounts} onlySupported={s.policy.allowOnlySupported} />
          </div>

          <details className="card mt howto">
            <summary><b>{L({ en: "How this agent was linked", vi: "Agent này được liên kết thế nào" })}</b></summary>
            <ol>
              <li>{L({ en: "On app.chain.link → CRE → Agents → Link Agent, enter the agent address (the SVA owner, never the SVA itself).", vi: "Trên app.chain.link → CRE → Agents → Link Agent, nhập địa chỉ agent (chủ SVA, không phải chính SVA)." })}</li>
              <li>{L({ en: "Generate token → it is EIP-712 typed data (OrganizationKeyLink). Sign it locally:", vi: "Generate token → đây là dữ liệu EIP-712 (OrganizationKeyLink). Ký ngay trên máy:" })}<pre className="code">npm run agent:link -- link-token.json</pre></li>
              <li>{L({ en: "Paste the signature, then turn on Agent Restriction, Send Limit and only the operations you need.", vi: "Dán chữ ký, rồi bật Agent Restriction, Send Limit và chỉ các thao tác cần dùng." })}</li>
              <li>{L({ en: "Check the token policy any time:", vi: "Kiểm tra chính sách token bất cứ lúc nào:" })}<pre className="code">npm run agent:policy -- base 0xTOKEN</pre></li>
            </ol>
          </details>
        </>
      )}
    </Page>
  );
}

function AgentCard({ s, when }: { s: Status; when: (iso: string) => string }) {
  const { L } = useI18n();
  const g = s.guardrails;
  const ops: [string, boolean][] = [
    [L({ en: "Lending", vi: "Cho vay" }), g.capabilities.aave],
    ["Swaps", g.capabilities.swap],
    [L({ en: "Transfers", vi: "Chuyển" }), g.capabilities.transfer],
    ["Bridging", g.capabilities.bridge],
  ];
  return (
    <div className="card agent-card">
      <div className="ac-top">
        <h3>{s.agent.name}</h3>
        <div className="ac-addr">
          <a className="mono" href={`https://basescan.org/address/${s.agent.address}`} target="_blank" rel="noreferrer">{short(s.agent.address, 6)}</a>
          {g.restricted ? (
            <span className="pill"><Lock size={12} /> Restricted</span>
          ) : (
            <span className="pill warn"><Unlock size={12} /> Unrestricted</span>
          )}
        </div>
      </div>
      <div className="ac-sec">
        <div className="ac-kv"><span>Send Limit ({L({ en: "per transaction", vi: "mỗi giao dịch" })})</span><b>{g.spend.max_usd_per_tx} <small>USD</small></b></div>
        <div className="ac-kv"><span>Send Limit (24 {L({ en: "hours", vi: "giờ" })})</span><b>{g.spend.max_usd_per_day} <small>USD</small></b></div>
      </div>
      <div className="ac-sec ac-ops">
        <span className="muted">Operations</span>
        <div className="ops">
          {ops.map(([name, on]) => (
            <span key={name} className={on ? "on" : ""}>
              {on ? <Check size={15} /> : <X size={15} />} {name}
            </span>
          ))}
        </div>
      </div>
      <div className="ac-sec ac-foot">
        <span>{g.linked ? <><ShieldCheck size={14} style={{ color: "rgb(var(--ok))" }} /> {L({ en: "Linked", vi: "Đã liên kết" })} · {when(s.agent.linkedAt)}</> : L({ en: "Not linked", vi: "Chưa liên kết" })}</span>
        <span>{L({ en: "Fee wallet", vi: "Ví trả phí" })}: <b>{s.feeUsdc === null ? "–" : `${s.feeUsdc.toFixed(3)} USDC`}</b> (Base)</span>
        <span className="muted">
          {s.source === "live" ? L({ en: "Live from Chainlink", vi: "Trực tiếp từ Chainlink" }) : L({ en: "Snapshot", vi: "Bản lưu" })} · {when(s.checkedAt)}
          {s.liveError && ` · ${s.liveError}`}
        </span>
      </div>
    </div>
  );
}

function TokenChecker({ counts, onlySupported }: { counts: Record<string, number>; onlySupported: boolean }) {
  const { L } = useI18n();
  const [chain, setChain] = useState("base");
  const [addr, setAddr] = useState("");
  const [v, setV] = useState<Verdict | null>(null);
  const check = () => setV(/^0x[0-9a-fA-F]{40}$/.test(addr.trim()) ? checkToken(chain, addr.trim()) : { allowed: false, reason: L({ en: "Enter a 0x address (40 hex characters).", vi: "Nhập địa chỉ 0x (40 ký tự hex)." }) });
  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>{L({ en: "Can the agent trade this token?", vi: "Agent có được giao dịch token này?" })}</h3>
      <p className="muted" style={{ fontSize: 13.5, marginTop: 0 }}>
        {onlySupported
          ? L({ en: "Only Chainlink-supported tokens, minus the denylist.", vi: "Chỉ token Chainlink hỗ trợ, trừ danh sách chặn." })
          : L({ en: "Any token except the denylist.", vi: "Mọi token trừ danh sách chặn." })}
      </p>
      <div className="addrow">
        <select className="input" value={chain} onChange={(e) => { setChain(e.target.value); setV(null); }} style={{ flex: "none", width: 130 }}>
          {Object.keys(counts).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <input className="input" placeholder="0x…" value={addr} onChange={(e) => { setAddr(e.target.value); setV(null); }} onKeyDown={(e) => e.key === "Enter" && check()} />
        <button className="btn" onClick={check}>{L({ en: "Check", vi: "Kiểm tra" })}</button>
      </div>
      {v && (
        <div className={`alert ${v.allowed ? "ok" : "bad"} mt`}>
          <div>
            <b className={v.allowed ? "ok-t" : "bad-t"}>{v.allowed ? "✔ " + L({ en: "Allowed", vi: "Được phép" }) : "✖ " + L({ en: "Blocked", vi: "Bị chặn" })}</b>
            {v.symbol && <b> · {v.symbol}</b>}
            <div className="muted" style={{ fontSize: 13.5, marginTop: 2 }}>{v.reason}</div>
          </div>
        </div>
      )}
      <div className="chips mt">
        {Object.entries(counts).map(([c, n]) => (
          <span key={c} className="pchip">{c}: {n} {L({ en: "tokens", vi: "token" })}</span>
        ))}
      </div>
    </div>
  );
}
