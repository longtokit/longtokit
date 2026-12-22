"use client";
// Agent Arena: builders' contest. Agents call the paid LongToKit API with their team id; settled payments score.
import Link from "next/link";
import { readJson } from "@/lib/read-json";
import { urls } from "@/lib/hosts";
import { useCallback, useEffect, useState } from "react";
import { Check, Copy, ExternalLink, Gavel, RefreshCw, ShieldX, Swords, Timer, Trophy, Users, Wallet } from "lucide-react";
import { useI18n, type Bi } from "@/components/i18n";
import { useSolanaSession } from "@/components/solana-auth";
import { Badge, Page, PageHead } from "@/components/ui";
import type { Team, TeamStats } from "@/core/arena";

type PubTeam = { id: string; name: string; framework: string; repo?: string; demo?: string; about?: string; owner: string; createdAt: number; judged: boolean };
type Row = { team: PubTeam; stats: TeamStats; auto: number; judge: number | null; total: number };
type State = {
  season: { name: string; start: number; end: number; phase: "upcoming" | "live" | "ended" };
  weights: { uniqueTokens: number; blocks: number; completeness: number; creativity: number };
  frameworks: string[];
  teams: number;
  boards: { mainnet: Row[]; testnet: Row[] };
  me: { wallet: string; isJudge: boolean; team: Team | null; rank: { mainnet: number; testnet: number } | null; stats: { mainnet: TeamStats; testnet: TeamStats } | null } | null;
  judging?: { id: string; name: string; repo?: string; demo?: string; judge: { completeness: number; creativity: number; note?: string } | null }[];
};

const FW_LABEL: Record<string, string> = { mcp: "MCP", "solana-agent-kit": "Solana Agent Kit", sdk: "SDK", eliza: "Eliza", goat: "GOAT", other: "Other" };
const MONO_REPO = "https://github.com/longtokit/agent-arena-mono-repo";
const GUIDE_VIDEO = "GAjRjC7GvaA";
const FW_OPTION: Record<string, string> = {
  mcp: "MCP (Claude Desktop / Cursor use @longtokit/mcp)",
  "solana-agent-kit": "Solana Agent Kit (plugin @longtokit/solana-agent-kit)",
  sdk: "SDK (TypeScript @longtokit/sdk)",
  eliza: "Eliza (ElizaOS agent)",
  goat: "GOAT (GOAT SDK agent)",
  other: "Other (plain HTTP + x402)",
};
const FW_HINT: Record<string, { en: string; vi: string }> = {
  mcp: { en: "Add to your MCP config: npx -y @longtokit/mcp, with LONGTOKIT_CLIENT_ID set to your team id.", vi: "Thêm vào cấu hình MCP: npx -y @longtokit/mcp, đặt LONGTOKIT_CLIENT_ID là mã đội." },
  "solana-agent-kit": { en: "npm i @longtokit/solana-agent-kit, then agent.use(createLongToKitPlugin(...)).", vi: "npm i @longtokit/solana-agent-kit, rồi agent.use(createLongToKitPlugin(...))." },
  sdk: { en: "npm i @longtokit/sdk. The starter agent in docs/arena uses this.", vi: "npm i @longtokit/sdk. Agent mẫu trong docs/arena dùng cách này." },
  eliza: { en: "Call LongToKit from an ElizaOS action via @longtokit/sdk or plain HTTP.", vi: "Gọi LongToKit từ một action ElizaOS qua @longtokit/sdk hoặc HTTP." },
  goat: { en: "Call LongToKit from a GOAT tool via @longtokit/sdk or plain HTTP.", vi: "Gọi LongToKit từ một tool GOAT qua @longtokit/sdk hoặc HTTP." },
  other: { en: "Send header x-longtokit-arena: <team id> on every paid call; pay the 402 with x402 v2.", vi: "Gửi header x-longtokit-arena: <mã đội> với mọi lượt trả phí; trả 402 bằng x402 v2." },
};
const slugOf = (name: string) => name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "<team-name>";
const dur = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return m >= 1440 ? `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h` : m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
};
const date = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
const usdc = (micro: number) => `${(micro / 1e6).toLocaleString("en-US", { maximumFractionDigits: 3 })} USDC`;

async function post(body: unknown) {
  const r = await fetch("/api/challenges/arena", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j;
}

export default function AgentArenaPage() {
  const { L } = useI18n();
  const s = useSolanaSession();
  const [st, setSt] = useState<State | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<"mainnet" | "testnet">("mainnet");

  const load = useCallback(() => {
    setLoading(true);
    fetch("/api/challenges/arena", { credentials: "same-origin", cache: "no-store" })
      .then(async (r) => {
        const j = await readJson<any>(r);
        if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
        setSt(j as State);
        setErr("");
      })
      .catch((e) => setErr((e as Error).message))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    load();
    window.addEventListener("ltk-session", load);
    return () => window.removeEventListener("ltk-session", load);
  }, [load]);

  const phase = st?.season.phase;
  const W = st?.weights ?? { uniqueTokens: 30, blocks: 20, completeness: 30, creativity: 20 };
  const rows = st?.boards[tab] ?? [];

  return (
    <Page>
      <PageHead
        eyebrow={L({ en: `Challenge · Builders · ${st?.season.name ?? "Season 1"}`, vi: `Challenge · Dành cho dev · ${st?.season.name ?? "Season 1"}` })}
        title="Agent Arena"
        sub={L({
          en: "Build an agent that checks every token with LongToKit before it trades. Ranked on real paid usage plus a judges' review of your build.",
          vi: "Xây agent kiểm tra mọi token bằng LongToKit trước khi giao dịch. Xếp hạng theo lượt dùng trả phí thật cộng điểm giám khảo chấm sản phẩm.",
        })}
        action={
          <button className="btn outline" onClick={load} disabled={loading}>
            <RefreshCw size={15} className={loading ? "spin" : ""} /> {L({ en: "Refresh", vi: "Làm mới" })}
          </button>
        }
      />

      {/* season banner */}
      {st && (
        <div className={`arena-season mt ${phase}`}>
          <div className="row" style={{ gap: 12 }}>
            {phase === "live" ? <span className="rh-live"><span className="rh-pulse" /> Live</span> : <Badge kind={phase === "upcoming" ? "info" : "mute"}>{phase === "upcoming" ? L({ en: "Starts soon", vi: "Sắp bắt đầu" }) : L({ en: "Ended", vi: "Đã kết thúc" })}</Badge>}
            <b>{st.season.name}</b>
            <span className="muted">{date(st.season.start)} → {date(st.season.end)} (UTC)</span>
          </div>
          <div className="row" style={{ gap: 18 }}>
            <span><Timer size={14} style={{ verticalAlign: -2 }} /> {phase === "upcoming" ? `${L({ en: "starts in", vi: "bắt đầu sau" })} ${dur(st.season.start - Date.now())}` : phase === "live" ? `${L({ en: "ends in", vi: "kết thúc sau" })} ${dur(st.season.end - Date.now())}` : L({ en: "final results below", vi: "kết quả cuối ở dưới" })}</span>
            <span><Users size={14} style={{ verticalAlign: -2 }} /> {st.teams} {L({ en: "teams", vi: "đội" })}</span>
          </div>
        </div>
      )}
      {err && <div className="alert bad mt">{err}</div>}

      {/* scoring */}
      <div className="grid g4 mt rh-rules">
        <Weight pts={W.uniqueTokens} tone="brand" t={{ en: "Distinct tokens", vi: "Token khác nhau" }} d={{ en: "Tokens your agent checked through settled paid calls. Relative to the top team.", vi: "Số token agent đã kiểm tra qua lượt gọi trả phí thành công. Tính tương đối với đội dẫn đầu." }} />
        <Weight pts={W.blocks} tone="bad" t={{ en: "Rugs stopped", vi: "Rug bị chặn" }} d={{ en: "Distinct tokens where a paid safe-swap quote refused the trade (verdict not SAFE).", vi: "Số token mà báo giá safe-swap trả phí đã từ chối (verdict không SAFE)." }} />
        <Weight pts={W.completeness} tone="ok" t={{ en: "Build quality", vi: "Độ hoàn thiện" }} d={{ en: "Judges: working demo, open repo, clear README.", vi: "Giám khảo: demo chạy được, repo mở, README rõ ràng." }} />
        <Weight pts={W.creativity} tone="mute" t={{ en: "Creativity", vi: "Sáng tạo" }} d={{ en: "Judges: new integrations (Eliza, GOAT, Telegram bots, trading agents…).", vi: "Giám khảo: tích hợp mới (Eliza, GOAT, bot Telegram, agent giao dịch…)." }} />
      </div>

      <div className="grid g2 mt-l" style={{ alignItems: "start" }}>
        <TeamPanel st={st} signIn={s.signIn} busy={s.busy} signedIn={!!s.address} onSaved={load} />
        <HowTo teamId={st?.me?.team?.id} />
      </div>

      {/* leaderboard */}
      <div className="card tablecard mt-l">
        <div className="tc-head">
          <b><Trophy size={15} style={{ verticalAlign: -2 }} /> {L({ en: "Leaderboard", vi: "Bảng xếp hạng" })}</b>
          <div className="chips">
            <button className={`chipbtn${tab === "mainnet" ? " on" : ""}`} onClick={() => setTab("mainnet")}>{L({ en: "Mainnet (counts)", vi: "Mainnet (tính giải)" })}</button>
            <button className={`chipbtn${tab === "testnet" ? " on" : ""}`} onClick={() => setTab("testnet")}>{L({ en: "Devnet (practice)", vi: "Devnet (luyện tập)" })}</button>
          </div>
        </div>
        <table className="table rh-table">
          <thead>
            <tr>
              <th style={{ width: 52 }}>#</th>
              <th>{L({ en: "Team", vi: "Đội" })}</th>
              <th className="r">{L({ en: "Tokens", vi: "Token" })}</th>
              <th className="r">{L({ en: "Stopped", vi: "Đã chặn" })}</th>
              <th className="r">{L({ en: "Paid calls", vi: "Lượt trả phí" })}</th>
              <th className="r">{L({ en: "Usage", vi: "Điểm dùng" })} /50</th>
              <th className="r">{L({ en: "Judges", vi: "Giám khảo" })} /50</th>
              <th className="r">{L({ en: "Total", vi: "Tổng" })}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.team.id} className={r.team.id === st?.me?.team?.id ? "rh-me" : ""}>
                <td className="rh-rank" data-label={L({ en: "#", vi: "#" })}><b>{i < 3 && r.total > 0 ? ["🥇", "🥈", "🥉"][i] : i + 1}</b></td>
                <td className="rh-main">
                  <b>{r.team.name}</b> <span className="side-tag">{FW_LABEL[r.team.framework] ?? r.team.framework}</span>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {r.team.repo && <a className="link" href={r.team.repo} target="_blank" rel="noreferrer">repo <ExternalLink size={11} /></a>}
                    {r.team.demo && <> · <a className="link" href={r.team.demo} target="_blank" rel="noreferrer">demo <ExternalLink size={11} /></a></>}
                    {!r.team.repo && !r.team.demo && r.team.owner}
                  </div>
                </td>
                <td className="r" data-label={L({ en: "Tokens", vi: "Token" })}>{r.stats.uniqueTokens}</td>
                <td className="r" data-label={L({ en: "Stopped", vi: "Đã chặn" })}>{r.stats.blocks}</td>
                <td className="r" data-label={L({ en: "Paid calls", vi: "Lượt trả phí" })}>{r.stats.paid}<div className="muted" style={{ fontSize: 11 }}>{usdc(r.stats.usdcMicro)}</div></td>
                <td className="r" data-label={L({ en: "Usage /50", vi: "Điểm dùng /50" })}>{r.auto}</td>
                <td className="r" data-label={L({ en: "Judges /50", vi: "Giám khảo /50" })}>{r.judge ?? <span className="muted">–</span>}</td>
                <td className="r" data-label={L({ en: "Total", vi: "Tổng" })}><b>{r.total}</b></td>
              </tr>
            ))}
            {st && !rows.length && <tr className="empty"><td colSpan={8} className="muted" style={{ textAlign: "center", padding: 32 }}>{L({ en: "No teams yet. Register yours above.", vi: "Chưa có đội nào. Đăng ký đội của bạn ở trên." })}</td></tr>}
          </tbody>
        </table>
        <div className="muted" style={{ padding: "12px 20px", fontSize: 12.5, borderTop: "1px solid rgb(var(--line))" }}>
          {tab === "mainnet"
            ? L({ en: "Mainnet calls count only during the season. Only settled x402 payments are counted: free calls and failed payments are not.", vi: "Lượt mainnet chỉ tính trong thời gian mùa giải. Chỉ tính thanh toán x402 thành công: lượt miễn phí và thanh toán lỗi không tính." })
            : L({ en: "Practice board: devnet / Sepolia payments, counted any time. Use it to check your setup; it does not decide prizes.", vi: "Bảng luyện tập: thanh toán devnet / Sepolia, tính mọi lúc. Dùng để kiểm tra cấu hình; không dùng để xét giải." })}
        </div>
      </div>

      {st?.judging && <JudgePanel items={st.judging} onSaved={load} />}

      <div className="alert info mt-l" style={{ justifyContent: "flex-start", flexWrap: "nowrap" }}>
        <ShieldX size={16} style={{ flex: "none" }} />
        <div className="muted" style={{ fontSize: 13 }}>
          {L({
            en: "No entry fee. LongToKit never holds your keys: your agent pays per call from its own wallet and signs its own trades. Prizes, if any, are announced separately. Usage made during the contest is reported separately on /stats.",
            vi: "Không phí tham gia. LongToKit không giữ khoá: agent tự trả phí từng lượt từ ví của mình và tự ký giao dịch. Giải thưởng (nếu có) công bố riêng. Lượt dùng phát sinh trong cuộc thi được báo cáo tách riêng trên /stats.",
          })}
        </div>
      </div>
    </Page>
  );
}

function Weight({ pts, tone, t, d }: { pts: number; tone: string; t: Bi; d: Bi }) {
  const { L } = useI18n();
  return (
    <div className={`card rh-rule ${tone}`}>
      <span className="rh-pts">{pts}</span>
      <h3 style={{ marginTop: 8 }}>{L(t)}</h3>
      <p>{L(d)}</p>
    </div>
  );
}

function TeamPanel({ st, signIn, busy, signedIn, onSaved }: { st: State | null; signIn: () => void; busy: boolean; signedIn: boolean; onSaved: () => void }) {
  const { L } = useI18n();
  const team = st?.me?.team ?? null;
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ name: "", framework: "mcp", repo: "", demo: "", about: "" });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (team) setF({ name: team.name, framework: team.framework, repo: team.repo ?? "", demo: team.demo ?? "", about: team.about ?? "" });
  }, [team]);

  if (!signedIn)
    return (
      <div className="card">
        <h3><Swords size={16} style={{ verticalAlign: -2 }} /> {L({ en: "Your team", vi: "Đội của bạn" })}</h3>
        <p>{L({ en: "Sign in with Phantom to register a team. One team per wallet; the wallet is the team owner.", vi: "Đăng nhập Phantom để đăng ký đội. Mỗi ví một đội; ví là chủ đội." })}</p>
        <p className="muted" style={{ fontSize: 12.5 }}><a className="link" href={`https://www.youtube.com/watch?v=${GUIDE_VIDEO}`} target="_blank" rel="noreferrer">{L({ en: "Watch the 3-minute registration guide", vi: "Xem video hướng dẫn đăng ký (3 phút)" })} <ExternalLink size={11} /></a></p>
        <button className="btn mt" onClick={signIn} disabled={busy}><Wallet size={15} /> {busy ? "…" : L({ en: "Sign in with Phantom", vi: "Đăng nhập Phantom" })}</button>
      </div>
    );

  const showForm = !team || edit;
  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      await post({ action: "team", ...f });
      setMsg({ ok: true, t: L({ en: "Saved.", vi: "Đã lưu." }) });
      setEdit(false);
      onSaved();
    } catch (e) {
      setMsg({ ok: false, t: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };
  const me = st?.me;
  return (
    <div className="card">
      <div className="row between">
        <h3 style={{ margin: 0 }}><Swords size={16} style={{ verticalAlign: -2 }} /> {team ? team.name : L({ en: "Register your team", vi: "Đăng ký đội" })}</h3>
        {!team && <a className="link" style={{ fontSize: 12.5 }} href={`https://www.youtube.com/watch?v=${GUIDE_VIDEO}`} target="_blank" rel="noreferrer">{L({ en: "Video guide", vi: "Video hướng dẫn" })} <ExternalLink size={11} /></a>}
        {team && !edit && st?.season.phase !== "ended" && <button className="btn outline sm" onClick={() => setEdit(true)}>{L({ en: "Edit", vi: "Sửa" })}</button>}
      </div>
      {team && !edit && me?.stats && (
        <>
          <div className="mt"><span className="muted">{L({ en: "Team id", vi: "Mã đội" })}:</span> <CopyCode text={team.id} /></div>
          <div className="grid g2 mt" style={{ gap: 10 }}>
            <Mini k={L({ en: "Mainnet rank", vi: "Hạng mainnet" })} v={me.rank?.mainnet ? `#${me.rank.mainnet}` : "–"} />
            <Mini k={L({ en: "Practice rank", vi: "Hạng luyện tập" })} v={me.rank?.testnet ? `#${me.rank.testnet}` : "–"} />
            <Mini k={L({ en: "Mainnet tokens / stopped", vi: "Token / chặn (mainnet)" })} v={`${me.stats.mainnet.uniqueTokens} / ${me.stats.mainnet.blocks}`} />
            <Mini k={L({ en: "Devnet tokens / stopped", vi: "Token / chặn (devnet)" })} v={`${me.stats.testnet.uniqueTokens} / ${me.stats.testnet.blocks}`} />
          </div>
          <div className="muted mt" style={{ fontSize: 12.5 }}>
            {me.stats.mainnet.lastAt || me.stats.testnet.lastAt
              ? `${L({ en: "Last paid call", vi: "Lượt trả phí gần nhất" })}: ${new Date(Math.max(me.stats.mainnet.lastAt, me.stats.testnet.lastAt)).toLocaleString()}`
              : L({ en: "No paid calls yet. Set the team id in your agent (right) and make one paid call.", vi: "Chưa có lượt trả phí. Đặt mã đội vào agent (bên phải) rồi gọi thử một lượt trả phí." })}
          </div>
          {!team.repo && <div className="alert warn mt" style={{ fontSize: 13 }}>{L({ en: "Add your repo link before the season ends: judges need it.", vi: "Thêm link repo trước khi hết mùa: giám khảo cần nó để chấm." })}</div>}
        </>
      )}
      {showForm && (
        <div className="stack mt" style={{ gap: 10 }}>
          <label className="arena-f">{L({ en: "Team name", vi: "Tên đội" })}<input className="input" value={f.name} maxLength={32} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Rug Busters" />
            <span className="arena-hint">{L({ en: "3–32 characters: letters, numbers, spaces and . _ -. Shown on the leaderboard.", vi: "3–32 ký tự: chữ, số, khoảng trắng và . _ -. Hiện trên bảng xếp hạng." })}</span>
          </label>
          <label className="arena-f">{L({ en: "Built with", vi: "Xây bằng" })}
            <select className="input" value={f.framework} onChange={(e) => setF({ ...f, framework: e.target.value })}>
              {(st?.frameworks ?? Object.keys(FW_LABEL)).map((k) => <option key={k} value={k}>{FW_OPTION[k] ?? FW_LABEL[k] ?? k}</option>)}
            </select>
            {FW_HINT[f.framework] && <span className="arena-hint">{L(FW_HINT[f.framework])}</span>}
          </label>
          <label className="arena-f">{L({ en: "Repo (https, your fork or pull request)", vi: "Repo (https, bản fork hoặc pull request)" })}<input className="input" value={f.repo} onChange={(e) => setF({ ...f, repo: e.target.value })} placeholder={`https://github.com/<you>/agent-arena-mono-repo/tree/main/${slugOf(f.name)}`} />
            <span className="arena-hint">
              {L({ en: "Do this before you register: fork ", vi: "Làm trước khi đăng ký: fork " })}
              <a className="link" href={MONO_REPO} target="_blank" rel="noreferrer">longtokit/agent-arena-mono-repo</a>
              {L({ en: ", add ", vi: ", thêm " })}<code>{slugOf(f.name)}/README.md</code>
              {L({ en: " (how to run, where the agent calls LongToKit, how it decides to buy or stop) and open a pull request, then paste the link to your folder or PR here. Once you have your team id, add it to that README and push.", vi: " (cách chạy, chỗ agent gọi LongToKit, cách agent quyết định mua hay dừng) rồi mở pull request, sau đó dán link thư mục hoặc PR vào đây. Có mã đội rồi thì thêm vào README đó và push." })}
            </span>
          </label>
          <label className="arena-f">{L({ en: "Demo video (optional: a 1–3 min screen recording, add or update it weekly)", vi: "Video demo (tuỳ chọn: quay màn hình 1–3 phút, thêm hoặc cập nhật theo tuần)" })}
            <input className="input" value={f.demo} onChange={(e) => setF({ ...f, demo: e.target.value })} placeholder="https://youtu.be/…" />
            <span className="arena-hint">
              {L({ en: "Show 3 things: 1) your agent running in a terminal, 2) one token it BLOCKED and one it bought, 3) your team on the practice board. Upload to YouTube (unlisted is fine), Loom or X and paste the link. Leave it empty now if you like; add it to your README too.", vi: "Quay 3 thứ: 1) agent chạy trong terminal, 2) một token bị chặn (BLOCKED) và một token được mua, 3) đội của bạn trên bảng luyện tập. Tải lên YouTube (Unlisted cũng được), Loom hoặc X rồi dán link. Có thể để trống lúc này; nhớ thêm vào README nữa." })}
            </span>
          </label>
          <label className="arena-f">{L({ en: "What does your agent do? (optional)", vi: "Agent của bạn làm gì? (tuỳ chọn)" })}<textarea className="input" rows={2} maxLength={280} value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} placeholder="Trading agent that never buys blind: every new token goes through LongToKit's safe swap quote first." />
            <span className="arena-hint">{L({ en: "In English, up to 280 characters: strategy, signal sources, how it handles risk.", vi: "Tiếng Anh, tối đa 280 ký tự: chiến lược, nguồn tín hiệu, cách quản lý rủi ro." })} · {f.about.length}/280</span>
          </label>
          <div className="row">
            <button className="btn" onClick={save} disabled={saving}>{saving ? "…" : team ? L({ en: "Save", vi: "Lưu" }) : L({ en: "Create team", vi: "Tạo đội" })}</button>
            {team && <button className="btn outline" onClick={() => setEdit(false)}>{L({ en: "Cancel", vi: "Huỷ" })}</button>}
          </div>
        </div>
      )}
      {msg && <div className={`alert ${msg.ok ? "ok" : "bad"} mt`} style={{ fontSize: 13 }}>{msg.t}</div>}
    </div>
  );
}

function HowTo({ teamId }: { teamId?: string }) {
  const { L } = useI18n();
  const [origin, setOrigin] = useState("https://<domain>");
  useEffect(() => setOrigin(urls().api || window.location.origin), []);
  const id = teamId ?? "arena-xxxxxxxxxx";
  const env = `LONGTOKIT_API=${origin}\nLONGTOKIT_TIER=solana-mainnet\nLONGTOKIT_CLIENT_ID=${id}\nSOLANA_AGENT_PRIVATE_KEY=<new keypair, a few USDC>\nMAX_USDC_PER_CALL=0.05`;
  const curl = `# any HTTP client: send the team id header\ncurl -H "x-longtokit-arena: ${id}" \\\n  ${origin}/api/mainnet/solana/risk/solana/<mint>`;
  return (
    <div className="card">
      <h3>{L({ en: "How to compete", vi: "Cách tham gia" })}</h3>
      <ol className="arena-steps">
        <li>{L({ en: "Fork longtokit/agent-arena-mono-repo, add your team folder (copy _template/) and open a pull request.", vi: "Fork longtokit/agent-arena-mono-repo, thêm thư mục đội (chép _template/) và mở pull request." })}</li>
        <li>{L({ en: "Register your team (left) with that repo link and copy the team id.", vi: "Đăng ký đội (bên trái) với link repo đó và chép mã đội." })}</li>
        <li>{L({ en: "Add the team id to your folder's README and push: the pull request updates.", vi: "Thêm mã đội vào README trong thư mục đội rồi push: pull request tự cập nhật." })}</li>
        <li>{L({ en: "Put it in your agent as LONGTOKIT_CLIENT_ID (SDK, MCP server, Solana Agent Kit plugin) or send the x-longtokit-arena header.", vi: "Đặt mã đó vào agent qua biến LONGTOKIT_CLIENT_ID (SDK, MCP server, plugin Solana Agent Kit) hoặc gửi header x-longtokit-arena." })}</li>
        <li>{L({ en: "Have the agent check tokens (risk) and ask for safe-swap quotes before buying. Each settled paid call is credited to your team.", vi: "Cho agent kiểm tra token (risk) và xin báo giá safe-swap trước khi mua. Mỗi lượt trả phí thành công được cộng cho đội." })}</li>
        <li>{L({ en: "Practise on devnet, then switch to mainnet for the season. Add a demo video before the end.", vi: "Luyện trên devnet trước, rồi chuyển sang mainnet khi vào mùa giải. Thêm video demo trước khi kết thúc." })}</li>
      </ol>
      <div className="muted mt" style={{ fontSize: 12 }}>MCP / SDK (.env)</div>
      <pre className="arena-code">{env}</pre>
      <pre className="arena-code">{curl}</pre>
      <div className="muted" style={{ fontSize: 12.5 }}>
        {L({ en: "Prices and endpoints:", vi: "Giá và endpoint:" })} <Link className="link" href="/marketplace">Agent API</Link>
      </div>
      <div className="muted mt" style={{ fontSize: 12 }}>{L({ en: "Video guide: register your team (3 min)", vi: "Video hướng dẫn đăng ký đội (3 phút)" })}</div>
      <div className="arena-video">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${GUIDE_VIDEO}?rel=0`}
          title="Agent Arena: register your team"
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      </div>
      <div className="muted" style={{ fontSize: 12.5 }}>
        <a className="link" href={`https://www.youtube.com/watch?v=${GUIDE_VIDEO}`} target="_blank" rel="noreferrer">{L({ en: "Watch on YouTube", vi: "Xem trên YouTube" })} <ExternalLink size={11} /></a>
      </div>
    </div>
  );
}

function JudgePanel({ items, onSaved }: { items: NonNullable<State["judging"]>; onSaved: () => void }) {
  const { L } = useI18n();
  const [vals, setVals] = useState<Record<string, { completeness: string; creativity: string; note: string }>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const v = (id: string, j: (typeof items)[number]["judge"]) => vals[id] ?? { completeness: j ? String(j.completeness) : "", creativity: j ? String(j.creativity) : "", note: j?.note ?? "" };
  return (
    <div className="card tablecard mt-l">
      <div className="tc-head"><b><Gavel size={15} style={{ verticalAlign: -2 }} /> {L({ en: "Judging (judges only)", vi: "Chấm điểm (chỉ giám khảo)" })}</b>{msg && <span className="muted">{msg}</span>}</div>
      <table className="table">
        <thead><tr><th>{L({ en: "Team", vi: "Đội" })}</th><th className="r">{L({ en: "Quality /30", vi: "Hoàn thiện /30" })}</th><th className="r">{L({ en: "Creativity /20", vi: "Sáng tạo /20" })}</th><th>{L({ en: "Note", vi: "Ghi chú" })}</th><th></th></tr></thead>
        <tbody>
          {items.map((t) => {
            const x = v(t.id, t.judge);
            const upd = (k: "completeness" | "creativity" | "note", val: string) => setVals({ ...vals, [t.id]: { ...x, [k]: val } });
            return (
              <tr key={t.id}>
                <td><b>{t.name}</b><div className="muted" style={{ fontSize: 12 }}>{t.repo ? <a className="link" href={t.repo} target="_blank" rel="noreferrer">repo</a> : L({ en: "no repo", vi: "chưa có repo" })}{t.demo && <> · <a className="link" href={t.demo} target="_blank" rel="noreferrer">demo</a></>}</div></td>
                <td className="r"><input className="input arena-num" type="number" min={0} max={30} value={x.completeness} onChange={(e) => upd("completeness", e.target.value)} /></td>
                <td className="r"><input className="input arena-num" type="number" min={0} max={20} value={x.creativity} onChange={(e) => upd("creativity", e.target.value)} /></td>
                <td><input className="input" value={x.note} maxLength={280} onChange={(e) => upd("note", e.target.value)} /></td>
                <td>
                  <button className="btn sm" onClick={async () => {
                    try {
                      await post({ action: "judge", teamId: t.id, ...x });
                      setMsg(`${t.name}: ${L({ en: "saved", vi: "đã lưu" })}`);
                      onSaved();
                    } catch (e) {
                      setMsg((e as Error).message);
                    }
                  }}>{L({ en: "Save", vi: "Lưu" })}</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Mini({ k, v }: { k: string; v: string }) {
  return <div className="arena-mini"><div className="muted" style={{ fontSize: 12 }}>{k}</div><b>{v}</b></div>;
}

function CopyCode({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button className="arena-copy mono" onClick={() => { navigator.clipboard?.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); }).catch(() => undefined); }}>
      {text} {ok ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}
