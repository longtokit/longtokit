"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Activity, Ban, Bell, Bot, Coins, Crosshair, Repeat, Scale, Swords, Trophy, Users } from "lucide-react";
import { Page, PageHead, fmt } from "@/components/ui";
import { useI18n } from "@/components/i18n";

type Flat = Record<string, number>;
type Day = { date: string } & Flat;
type Slice = { total: Flat; days: Day[] };
type TierData = Slice & { contest?: Slice; organic?: Slice };
type Scope = "all" | "organic" | "contest";
type Challenges = { rugHunter: { players: number; picks: number; settled: number; beats: number }; arena: { teams: number }; rugDuel?: { players: number; picks: number; human: number; agent: number } };
type Acc = { tracked: number; rows: { verdict: string; tracked: number; n1: number; rug1: number; n7: number; rug7: number }[]; rugRule: string } | null;
type Batches = { network: string; every: number; size: number; perDay: number; total: number; last24h: number; latest: { id: string; at: number; nextAt: number; scored: number; size: number; verdicts: Record<string, number> } | null } | null;
type Stats = { batches?: Batches[]; tiers: { testnet: TierData; mainnet: TierData }; currentTier: "testnet" | "mainnet"; accounts: { phantom: number; telegram: number }; accuracy: Acc; challenges?: Challenges };

const n = (o: Flat | undefined, k: string) => Number(o?.[k] ?? 0);
const pct = (a: number, b: number) => (b ? `${fmt((a / b) * 100, 0)}%` : "–");
const usdc = (micro: number) => `${(micro / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })} USDC`;

export default function StatsPage() {
  const { L } = useI18n();
  const [s, setS] = useState<Stats | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<"testnet" | "mainnet" | null>(null);
  const [scope, setScope] = useState<Scope>("all");
  useEffect(() => {
    fetch("/api/stats")
      .then((r) => r.json())
      .then((j: Stats) => {
        setS(j);
        setTab((t) => t ?? j.currentTier);
      })
      .catch((e) => setErr(String(e)));
  }, []);
  const full = s && tab ? s.tiers[tab] : null;
  // the slice the cards and the chart show: everything, organic only (contest usage removed), or contest only
  const tier: Slice | null = full ? (scope === "organic" ? (full.organic ?? full) : scope === "contest" ? (full.contest ?? { total: {}, days: full.days.map((d) => ({ date: d.date }) as Day) }) : full) : null;
  const t = tier?.total;
  const today = tier?.days[tier.days.length - 1];
  const contestShare = full ? n(full.contest?.total, "checks") + n(full.contest?.total, "paid") : 0;

  return (
    <Page>
      <PageHead
        eyebrow="LongToKit"
        title={L({ en: "Public stats", vi: "Số liệu công khai" })}
        sub={L({
          en: "Live usage and an honest accuracy check, split into Testnet / Devnet and Mainnet. Counts are anonymous.",
          vi: "Mức sử dụng thực tế và kiểm tra độ chính xác, tách riêng Testnet / Devnet và Mainnet. Số liệu ẩn danh.",
        })}
        action={<Link className="btn outline" href="/pitch">One-pager</Link>}
      />
      {err && <div className="alert bad mt">{err}</div>}
      {!s && !err && <div className="muted mt">…</div>}
      {s && tier && (
        <>
          <div className="tabs mt" role="tablist">
            {(["testnet", "mainnet"] as const).map((k) => (
              <button key={k} role="tab" aria-selected={tab === k} className={`tab${tab === k ? " active" : ""}`} onClick={() => setTab(k)}>
                {k === "testnet" ? "Testnet / Devnet" : "Mainnet"}
                {s.currentTier === k && <span className="tab-live">{L({ en: "current", vi: "đang chạy" })}</span>}
              </button>
            ))}
          </div>
          <div className="muted" style={{ fontSize: 13, margin: "10px 0 0" }}>
            {tab === "testnet"
              ? L({ en: "Payments on Solana devnet / Ethereum Sepolia (test USDC), plus all free usage while the server charges on testnets.", vi: "Thanh toán trên Solana devnet / Ethereum Sepolia (USDC thử nghiệm), cùng mọi lượt dùng miễn phí trong thời gian máy chủ thu phí trên testnet." })
              : L({ en: "Payments in real USDC (Solana mainnet, Base, Ethereum…), plus all free usage once the server charges on mainnet.", vi: "Thanh toán bằng USDC thật (Solana mainnet, Base, Ethereum…), cùng mọi lượt dùng miễn phí khi máy chủ đã thu phí trên mainnet." })}
          </div>

          <div className="row between mt" style={{ gap: 10 }}>
            <div className="chips" role="tablist" aria-label="Scope">
              {(["all", "organic", "contest"] as const).map((k) => (
                <button key={k} role="tab" aria-selected={scope === k} className={`chipbtn${scope === k ? " on" : ""}`} onClick={() => setScope(k)}>
                  {k === "all" ? L({ en: "All usage", vi: "Tất cả" }) : k === "organic" ? L({ en: "Organic (no contests)", vi: "Tự nhiên (không tính cuộc thi)" }) : L({ en: "From challenges", vi: "Từ cuộc thi" })}
                </button>
              ))}
            </div>
            {contestShare > 0 && scope === "all" && (
              <span className="muted" style={{ fontSize: 12.5 }}>
                <Trophy size={12} style={{ verticalAlign: -1 }} /> {L({ en: "includes usage from challenges, see the breakdown below", vi: "có cả lượt dùng từ cuộc thi, xem bảng tách ở dưới" })}
              </span>
            )}
          </div>

          <div className="sol-stats mt">
            <Card icon={Activity} label={L({ en: "Token checks", vi: "Lượt kiểm tra token" })} v={n(t, "checks")} sub={`${L({ en: "today", vi: "hôm nay" })} ${n(today, "checks")} · UI ${n(t, "via_web")} · API ${n(t, "via_api")}`} />
            <Card icon={Ban} label={L({ en: "Unique BLOCK tokens", vi: "Token BLOCK (không trùng)" })} v={n(t, "ublock")} sub={`${L({ en: "today", vi: "hôm nay" })} ${n(today, "ublock")} · ${n(t, "v_block")} ${L({ en: "BLOCK verdicts", vi: "lượt ra BLOCK" })}`} />
            <Card icon={Coins} label={L({ en: "Settled x402 payments", vi: "Thanh toán x402 thành công" })} v={n(t, "paid")} sub={`${usdc(n(t, "usdc_micro"))} · Solana ${n(t, "paid_solana")} · EVM ${n(t, "paid_evm")} · ${n(t, "upayer")} ${L({ en: "payers", vi: "ví trả" })}`} />
            <Card icon={Bot} label={L({ en: "Distinct integrations", vi: "Tích hợp riêng biệt" })} v={n(t, "uclients")} sub={`MCP ${n(t, "uclient_mcp")} · SAK ${n(t, "uclient_sak")} · SDK ${n(t, "uclient_sdk")} · ${n(t, "via_mcp") + n(t, "via_sak") + n(t, "via_sdk")} ${L({ en: "calls", vi: "lượt gọi" })}`} />
            <Card icon={Repeat} label={L({ en: "Safe quotes", vi: "Báo giá an toàn" })} v={n(t, "quote_ok")} sub={`${L({ en: "refused", vi: "từ chối" })} ${n(t, "quote_denied")}`} />
            <Card icon={Users} label={L({ en: "Accounts (all networks)", vi: "Tài khoản (mọi mạng)" })} v={s.accounts.phantom} sub={`Phantom · ${s.accounts.telegram} ${L({ en: "with Telegram alerts", vi: "có cảnh báo Telegram" })}`} extra={<Bell size={11} />} />
          </div>

          <h2 className="sol-h2">{L({ en: "Rug Radar batches", vi: "Lượt quét Rug Radar" })}</h2>
          <div className="muted" style={{ fontSize: 13, margin: "-4px 0 10px" }}>
            {L({ en: "Not split by tier: the same batch serves the web, the challenges and agents.", vi: "Không tách theo mạng thử/thật: cùng một lượt quét phục vụ web, challenge và agent." })}
          </div>
          {(s.batches ?? []).filter(Boolean).map((b) => (
            <div key={b!.network} className="sol-stats" style={{ marginBottom: 14 }}>
              <Card icon={Crosshair} label={`${b!.network === "base" ? "Base" : "Solana"} \u00b7 ${L({ en: "latest batch", vi: "lượt mới nhất" })}`} v={b!.latest ? `${b!.latest.id.slice(11)}:00 UTC` : "–"} sub={b!.latest ? `${b!.latest.id.slice(0, 10)} · ${b!.latest.scored}/${b!.latest.size} tokens · ${L({ en: "next", vi: "lượt sau" })} ${new Date(b!.latest.nextAt).toISOString().slice(11, 16)} UTC` : L({ en: "none yet: open Rug Radar or run npm run batch", vi: "chưa có: mở Rug Radar hoặc chạy npm run batch" })} />
              <Card icon={Scale} label={L({ en: "BLOCK in the latest batch", vi: "BLOCK trong lượt mới nhất" })} v={b!.latest ? n(b!.latest.verdicts, "BLOCK") : 0} sub={`${n(b!.latest?.verdicts, "CAUTION")} CAUTION · ${n(b!.latest?.verdicts, "SAFE")} SAFE`} />
              <Card icon={Repeat} label={L({ en: "Batches in the last 24 h", vi: "Số lượt trong 24 giờ" })} v={b!.last24h} sub={`${L({ en: "of", vi: "trên" })} ${b!.perDay} ${L({ en: "planned", vi: "theo lịch" })} · ${b!.total} ${L({ en: "in all", vi: "tổng cộng" })}`} />
            </div>
          ))}

          <h2 className="sol-h2">{L({ en: "Per day (30 days)", vi: "Theo ngày (30 ngày)" })}</h2>
          <DayChart days={tier.days} L={L} />

          <h2 className="sol-h2" id="challenges">{L({ en: "Challenges: organic vs contest", vi: "Challenges: tự nhiên và từ cuộc thi" })}</h2>
          <ChallengeBreakdown tier={full!} ch={s.challenges} L={L} />

          <h2 className="sol-h2">{L({ en: "Accuracy check", vi: "Kiểm tra độ chính xác" })}</h2>
          <AccuracyTable acc={s.accuracy} L={L} />
        </>
      )}
    </Page>
  );
}

function ChallengeBreakdown({ tier, ch, L }: { tier: TierData; ch?: Challenges; L: (b: { en: string; vi: string }) => string }) {
  const all = tier.total;
  const c = tier.contest?.total ?? {};
  const o = tier.organic?.total ?? all;
  const rows: { k: string; label: string; fmt?: (v: number) => string }[] = [
    { k: "checks", label: L({ en: "Token checks", vi: "Lượt kiểm tra token" }) },
    { k: "ublock", label: L({ en: "Unique BLOCK tokens", vi: "Token BLOCK (không trùng)" }) },
    { k: "paid", label: L({ en: "Settled x402 payments", vi: "Thanh toán x402 thành công" }) },
    { k: "usdc_micro", label: "USDC", fmt: (v) => (v / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 }) },
    { k: "upayer", label: L({ en: "Distinct paying wallets", vi: "Ví trả phí riêng biệt" }) },
    { k: "uclients", label: L({ en: "Distinct integrations", vi: "Tích hợp riêng biệt" }) },
    { k: "quote_denied", label: L({ en: "Swaps refused (safe quote)", vi: "Lệnh swap bị từ chối" }) },
  ];
  const f = (r: (typeof rows)[number], v: number) => (r.fmt ? r.fmt(v) : v.toLocaleString("en-US"));
  return (
    <>
      <div className="card tablecard">
        <div className="tc-head">
          <div className="muted" style={{ fontSize: 13.5, maxWidth: 860 }}>
            {L({
              en: "Usage that comes from a challenge is counted twice: in the normal totals and in a separate contest bucket. Organic = all − contest. Agent Arena calls are recognised by the team id (arena-…); Rug Hunter checks by the game's token links.",
              vi: "Lượt dùng đến từ cuộc thi được ghi hai nơi: vào tổng bình thường và vào một bộ đếm cuộc thi riêng. Tự nhiên = tất cả − cuộc thi. Lượt của Agent Arena nhận ra nhờ mã đội (arena-…); lượt của Rug Hunter nhận ra nhờ link token trong game.",
            })}
          </div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="table">
            <thead>
              <tr>
                <th>{L({ en: "Metric", vi: "Chỉ số" })}</th>
                <th className="r">{L({ en: "All", vi: "Tất cả" })}</th>
                <th className="r">{L({ en: "Organic", vi: "Tự nhiên" })}</th>
                <th className="r">{L({ en: "From challenges", vi: "Từ cuộc thi" })}</th>
                <th className="r">{L({ en: "Contest share", vi: "Tỉ lệ cuộc thi" })}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.k}>
                  <td>{r.label}</td>
                  <td className="r mono">{f(r, n(all, r.k))}</td>
                  <td className="r mono"><b>{f(r, n(o, r.k))}</b></td>
                  <td className="r mono">{f(r, n(c, r.k))}</td>
                  <td className="r mono muted">{pct(n(c, r.k), n(all, r.k))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="muted" style={{ fontSize: 12, padding: "10px 18px" }}>
          {L({ en: "By source", vi: "Theo nguồn" })}: Agent Arena {n(c, "src_arena").toLocaleString("en-US")} · Rug Hunter {n(c, "src_rug-hunter").toLocaleString("en-US")} · Rug Duel {n(c, "src_rug-duel").toLocaleString("en-US")} {L({ en: "events (checks + payments)", vi: "sự kiện (kiểm tra + thanh toán)" })}.{" "}
          {L({ en: "Distinct counts in the Organic column are a lower bound: a token or wallet seen both in and out of a contest is removed.", vi: "Số đếm không trùng ở cột Tự nhiên là cận dưới: token hay ví xuất hiện cả trong lẫn ngoài cuộc thi bị trừ đi." })}
        </div>
      </div>
      <div className="sol-stats mt">
        <Link href="/challenges/rug-hunter" className="card sol-stat">
          <div className="muted" style={{ fontSize: 12.5, display: "flex", gap: 6, alignItems: "center" }}><Crosshair size={13} /> Rug Hunter Weekly</div>
          <div style={{ fontSize: 26, fontWeight: 600, marginTop: 4 }}>{(ch?.rugHunter.picks ?? 0).toLocaleString("en-US")}</div>
          <div className="muted" style={{ fontSize: 12 }}>{L({ en: "calls", vi: "lượt đoán" })} · {ch?.rugHunter.players ?? 0} {L({ en: "players", vi: "người chơi" })} · {ch?.rugHunter.settled ?? 0} {L({ en: "scored", vi: "đã chấm" })} · {ch?.rugHunter.beats ?? 0} {L({ en: "beat the model", vi: "thắng mô hình" })}</div>
        </Link>
        <Link href="/challenges/agent-arena" className="card sol-stat">
          <div className="muted" style={{ fontSize: 12.5, display: "flex", gap: 6, alignItems: "center" }}><Swords size={13} /> Agent Arena</div>
          <div style={{ fontSize: 26, fontWeight: 600, marginTop: 4 }}>{(ch?.arena.teams ?? 0).toLocaleString("en-US")}</div>
          <div className="muted" style={{ fontSize: 12 }}>{L({ en: "teams", vi: "đội" })} · {n(c, "src_arena").toLocaleString("en-US")} {L({ en: "events in this tab", vi: "sự kiện ở tab này" })}</div>
        </Link>
        <Link href="/challenges/rug-duel" className="card sol-stat">
          <div className="muted" style={{ fontSize: 12.5, display: "flex", gap: 6, alignItems: "center" }}><Scale size={13} /> Rug Duel</div>
          <div style={{ fontSize: 26, fontWeight: 600, marginTop: 4 }}>{(ch?.rugDuel?.picks ?? 0).toLocaleString("en-US")}</div>
          <div className="muted" style={{ fontSize: 12 }}>{L({ en: "calls", vi: "lượt đoán" })} · 👤 {ch?.rugDuel?.human ?? 0} · 🤖 {ch?.rugDuel?.agent ?? 0} · {ch?.rugDuel?.players ?? 0} {L({ en: "players", vi: "người chơi" })}</div>
        </Link>
      </div>
    </>
  );
}

function Card({ icon: Icon, label, v, sub, extra }: { icon: typeof Activity; label: string; v: number | string; sub: string; extra?: React.ReactNode }) {
  return (
    <div className="card sol-stat">
      <div className="muted" style={{ fontSize: 12.5, display: "flex", gap: 6, alignItems: "center" }}><Icon size={13} /> {label}</div>
      <div style={{ fontSize: 26, fontWeight: 600, marginTop: 4 }}>{typeof v === "number" ? v.toLocaleString("en-US") : v}</div>
      <div className="muted" style={{ fontSize: 12 }}>{extra} {sub}</div>
    </div>
  );
}

function DayChart({ days, L }: { days: Day[]; L: (b: { en: string; vi: string }) => string }) {
  const max = Math.max(1, ...days.map((d) => n(d, "checks")));
  return (
    <div className="card stats-chart">
      <div className="bars">
        {days.map((d) => {
          const c = n(d, "checks");
          const b = n(d, "v_block");
          return (
            <div key={d.date} className="bar" title={`${d.date}: ${c} checks · ${n(d, "ublock")} unique BLOCK · ${n(d, "paid")} paid · ${n(d, "uclients")} new integrations`}>
              <div className="bar-total" style={{ height: `${(c / max) * 100}%` }}>
                <div className="bar-block" style={{ height: c ? `${(b / c) * 100}%` : 0 }} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="row between muted" style={{ fontSize: 12, marginTop: 6 }}>
        <span>{days[0]?.date}</span>
        <span><span className="legend-dot total" /> {L({ en: "checks", vi: "lượt kiểm tra" })} <span className="legend-dot block" /> BLOCK</span>
        <span>{days[days.length - 1]?.date}</span>
      </div>
    </div>
  );
}

function AccuracyTable({ acc, L }: { acc: Acc; L: (b: { en: string; vi: string }) => string }) {
  const block = acc?.rows.find((r) => r.verdict === "BLOCK");
  const safe = acc?.rows.find((r) => r.verdict === "SAFE");
  return (
    <div className="card tablecard">
      <div className="tc-head">
        <div style={{ fontSize: 13.5, maxWidth: 820 }}>
          <div className="row" style={{ gap: 18, flexWrap: "wrap", marginBottom: 8 }}>
            <span><b className="bad-t">{block ? pct(block.rug7, block.n7) : "–"}</b> <span className="muted">{L({ en: "of BLOCK tokens rugged within 7 days", vi: "token BLOCK thật sự rug trong 7 ngày" })}</span></span>
            <span><b className="ok-t">{safe ? pct(safe.rug7, safe.n7) : "–"}</b> <span className="muted">{L({ en: "of SAFE tokens rugged within 7 days", vi: "token SAFE bị rug trong 7 ngày" })}</span></span>
          </div>
          <div className="muted">
            {L({
              en: "Token data always comes from mainnet pools, so this table is the same in both tabs. Every token Rug Radar sees is saved with its first verdict and re-checked after 24 hours and 7 days; it counts as rugged when liquidity drops by 90% or more.",
              vi: "Dữ liệu token luôn lấy từ pool mainnet nên bảng này giống nhau ở cả hai tab. Mọi token Rug Radar thấy đều được lưu kèm kết luận đầu tiên và kiểm tra lại sau 24 giờ và 7 ngày; bị tính là rug khi thanh khoản giảm từ 90% trở lên.",
            })}
          </div>
        </div>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              <th>{L({ en: "First verdict", vi: "Kết luận ban đầu" })}</th>
              <th className="r">{L({ en: "Tracked", vi: "Đang theo dõi" })}</th>
              <th className="r">{L({ en: "Checked at 24h", vi: "Đã đo sau 24h" })}</th>
              <th className="r">{L({ en: "Rugged by 24h", vi: "Rug sau 24h" })}</th>
              <th className="r">{L({ en: "Checked at 7d", vi: "Đã đo sau 7 ngày" })}</th>
              <th className="r">{L({ en: "Rugged by 7d", vi: "Rug sau 7 ngày" })}</th>
            </tr>
          </thead>
          <tbody>
            {(acc?.rows ?? []).map((r) => (
              <tr key={r.verdict}>
                <td><b className={r.verdict === "BLOCK" ? "bad-t" : r.verdict === "SAFE" ? "ok-t" : "warn-t"}>{r.verdict}</b></td>
                <td className="r mono">{r.tracked}</td>
                <td className="r mono">{r.n1}</td>
                <td className="r mono">{pct(r.rug1, r.n1)}</td>
                <td className="r mono">{r.n7}</td>
                <td className="r mono">{pct(r.rug7, r.n7)}</td>
              </tr>
            ))}
            {!acc && (
              <tr><td colSpan={6} className="muted">{L({ en: "Collecting data: the first numbers appear 24 hours after the tracker starts.", vi: "Đang thu dữ liệu: số đầu tiên có sau 24 giờ kể từ khi bắt đầu theo dõi." })}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="muted" style={{ fontSize: 12, padding: "10px 18px" }}>
        {L({ en: "Tokens tracked since start", vi: "Token đã theo dõi từ đầu" })}: {acc?.tracked ?? 0} · {L({ en: "Automated analysis, not financial advice.", vi: "Phân tích tự động, không phải lời khuyên đầu tư." })} · <Link href="/radar">Rug Radar</Link>
      </div>
    </div>
  );
}
