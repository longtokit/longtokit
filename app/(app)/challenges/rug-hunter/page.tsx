"use client";
// Rug Hunter Weekly: call RUG or LIVE on tokens LongToKit saw in the last 24h; the 7-day check scores you.
import Link from "next/link";
import { readJson } from "@/lib/read-json";
import { useCallback, useEffect, useState } from "react";
import { Check, Crosshair, HeartPulse, Info, Lock, RefreshCw, Skull, Timer, Trophy, Wallet, X } from "lucide-react";
import { tokenHref } from "@/components/analysis";
import { useI18n, type Bi } from "@/components/i18n";
import { shortSol, useSolanaSession } from "@/components/solana-auth";
import { Badge, NetBadge, Page, PageHead, Verdict, usdCompact } from "@/components/ui";
import type { Call, Pick, Summary } from "@/core/rug-hunter";

type PoolToken = { network: string; address: string; symbol: string; kind: string; verdict: string; score: number; flags: string[]; liq0: number; seenAt: number; closesAt: number };
type State = {
  week: string;
  current: string;
  weeks: string[];
  weekEndsAt: number;
  batch?: { id: string; at: number; nextAt: number; size: number; scored: number; hours: number; perDay: number } | null;
  rules: { maxPicksPerWeek: number; pickWindowH: number; points: { beat: number; undecided: number; agree: number; wrong: number } };
  minLiquidityUsd: number;
  pool: PoolToken[];
  board: { players: number; rows: (Summary & { wallet: string })[] };
  me: { wallet: string; picks: Pick[]; summary: Summary; rank: number | null; picksLeft: number } | null;
};

const ago = (t: number) => {
  const m = Math.max(1, Math.round((Date.now() - t) / 60000));
  return m < 60 ? `${m}m` : `${Math.round(m / 60)}h`;
};
const left = (t: number) => {
  const m = Math.max(0, Math.round((t - Date.now()) / 60000));
  if (m >= 48 * 60) return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
};
const dateOf = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "2-digit", month: "short" });

export default function RugHunterPage() {
  const { L } = useI18n();
  const s = useSolanaSession();
  const [week, setWeek] = useState<string | undefined>(undefined);
  const [st, setSt] = useState<State | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    fetch(`/api/challenges/rug-hunter${week ? `?week=${week}` : ""}`, { credentials: "same-origin", cache: "no-store" })
      .then(async (r) => {
        const j = await readJson<any>(r);
        if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
        setSt(j as State);
        setErr("");
      })
      .catch((e) => setErr((e as Error).message))
      .finally(() => setLoading(false));
  }, [week]);
  useEffect(() => {
    load();
    window.addEventListener("ltk-session", load);
    return () => window.removeEventListener("ltk-session", load);
  }, [load]);

  const pick = async (t: PoolToken, call: Call) => {
    setBusy(`${t.address}|${call}`);
    try {
      const r = await fetch("/api/challenges/rug-hunter", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ network: t.network, address: t.address, call }) });
      const j = await readJson<any>(r);
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      setToast(L({ en: `Locked: ${t.symbol} → ${call}. Scored ~7 days after first sighting.`, vi: `Đã chốt: ${t.symbol} → ${call}. Có kết quả khoảng 7 ngày sau lần ghi nhận đầu.` }));
      setTimeout(() => setToast(null), 4000);
      load();
    } catch (e) {
      setToast((e as Error).message);
      setTimeout(() => setToast(null), 5000);
    } finally {
      setBusy(null);
    }
  };

  const isCurrent = !!st && st.week === st.current;
  const mineByToken = new Map((st?.me?.picks ?? []).map((p) => [`${p.network}:${p.address}`, p]));
  const P = st?.rules.points ?? { beat: 10, undecided: 5, agree: 2, wrong: -4 };

  return (
    <Page>
      <PageHead
        eyebrow={L({ en: "Challenge · Season 1", vi: "Challenge · Mùa 1" })}
        title="Rug Hunter Weekly"
        sub={L({
          en: "Call RUG or LIVE on tokens LongToKit spotted in the last 24 hours. Seven days later the liquidity check scores you. Beat the model to win big.",
          vi: "Đoán RUG hay SỐNG cho các token LongToKit vừa phát hiện trong 24 giờ qua. 7 ngày sau, phép đo thanh khoản sẽ chấm điểm. Thắng mô hình để ăn điểm lớn.",
        })}
        action={
          <button className="btn outline" onClick={load} disabled={loading}>
            <RefreshCw size={15} className={loading ? "spin" : ""} /> {L({ en: "Refresh", vi: "Làm mới" })}
          </button>
        }
      />

      {/* scoring rules */}
      <div className="grid g4 mt rh-rules">
        <Rule icon={Trophy} tone="brand" pts={P.beat} t={{ en: "Beat the model", vi: "Thắng mô hình" }} d={{ en: "Right, and LongToKit said the opposite (SAFE→rug, BLOCK→lived)", vi: "Đoán đúng, còn LongToKit nói ngược lại (SAFE→rug, BLOCK→sống)" }} />
        <Rule icon={Crosshair} tone="ok" pts={P.undecided} t={{ en: "Call the CAUTION", vi: "Chốt token CAUTION" }} d={{ en: "Right on a token the model left undecided", vi: "Đoán đúng token mà mô hình để lửng" }} />
        <Rule icon={Check} tone="mute" pts={P.agree} t={{ en: "Agree and right", vi: "Đồng ý và đúng" }} d={{ en: "Right, same call as the model", vi: "Đoán đúng, trùng với mô hình" }} />
        <Rule icon={X} tone="bad" pts={P.wrong} t={{ en: "Wrong", vi: "Sai" }} d={{ en: "Rug = liquidity down ≥ 90% after 7 days", vi: "Rug = thanh khoản giảm ≥ 90% sau 7 ngày" }} />
      </div>

      {/* week + me */}
      <div className="grid g4 mt rh-kpis">
        <div className="card">
          <div className="muted">{L({ en: "Week", vi: "Tuần" })}</div>
          <div className="row mt" style={{ gap: 6 }}>
            {(st?.weeks ?? []).map((w) => (
              <button key={w} className={`chipbtn${st?.week === w ? " on" : ""}`} onClick={() => setWeek(w)}>{w.replace(/^\d{4}-/, "")}</button>
            ))}
          </div>
          {st && isCurrent && <div className="muted mt"><Timer size={13} style={{ verticalAlign: -2 }} /> {L({ en: "Picks close in", vi: "Hết tuần sau" })} {left(st.weekEndsAt)}</div>}
          {st && !isCurrent && <div className="muted mt">{L({ en: "Past week: scores settle ~7 days after each pick", vi: "Tuần trước: điểm chốt dần ~7 ngày sau mỗi lượt" })}</div>}
        </div>
        <div className="card"><div className="muted">{L({ en: "Your points", vi: "Điểm của bạn" })}</div><div className="big">{st?.me ? st.me.summary.pts : "–"}</div><div className="muted">{st?.me?.rank ? `#${st.me.rank} / ${st.board.players}` : L({ en: "not ranked yet", vi: "chưa xếp hạng" })}</div></div>
        <div className="card"><div className="muted">{L({ en: "Calls", vi: "Lượt đoán" })}</div><div className="big">{st?.me ? `${st.me.summary.picks}/${st.rules.maxPicksPerWeek}` : "–"}</div><div className="muted">{st?.me ? `${st.me.summary.pending} ${L({ en: "pending", vi: "đang chờ" })} · ${st.me.summary.correct} ${L({ en: "right", vi: "đúng" })}` : ""}</div></div>
        <div className="card"><div className="muted">{L({ en: "Model beaten", vi: "Lần thắng mô hình" })}</div><div className="big ok-t">{st?.me ? st.me.summary.beats : "–"}</div><div className="muted">{st ? `${st.board.players} ${L({ en: "hunters this week", vi: "thợ săn tuần này" })}` : ""}</div></div>
      </div>

      {err && <div className="alert bad mt">{err}</div>}
      {!s.address && (
        <div className="alert info mt">
          <div><b>{L({ en: "Sign in to play.", vi: "Đăng nhập để chơi." })}</b> <span className="muted">{L({ en: "Your Phantom wallet is your player id. Signing a message is free and sends no transaction.", vi: "Ví Phantom là danh tính người chơi. Ký tin nhắn miễn phí, không gửi giao dịch." })}</span></div>
          <button className="btn sm" onClick={s.signIn} disabled={s.busy}><Wallet size={14} /> {s.busy ? "…" : L({ en: "Sign in with Phantom", vi: "Đăng nhập Phantom" })}</button>
        </div>
      )}

      {/* pool */}
      {isCurrent && (
        <div className="card tablecard mt-l">
          <div className="tc-head">
            <div><b>{L({ en: "Open tokens", vi: "Token đang mở" })}</b> <span className="muted">· {L({ en: `first seen < ${st?.rules.pickWindowH ?? 24}h ago, liquidity ≥ ${usdCompact(st?.minLiquidityUsd ?? 0)}`, vi: `ghi nhận < ${st?.rules.pickWindowH ?? 24} giờ, thanh khoản ≥ ${usdCompact(st?.minLiquidityUsd ?? 0)}` })}</span>{st?.batch && <span className="muted"> · {L({ en: `from Rug Radar batches (${st.batch.size} tokens every ${st.batch.hours} h), next at`, vi: `từ các lượt quét Rug Radar (${st.batch.size} token mỗi ${st.batch.hours} giờ), lượt sau lúc` })} {`${new Date(st.batch.nextAt).toISOString().slice(11, 16)} UTC`}</span>}</div>
            <span className="muted">{st?.pool.length ?? 0} token · CoinGecko onchain</span>
          </div>
          <table className="table rh-table">
            <thead>
              <tr>
                <th>Token</th>
                <th className="r">{L({ en: "Seen", vi: "Ghi nhận" })}</th>
                <th className="r">{L({ en: "Liquidity", vi: "Thanh khoản" })}</th>
                <th>LongToKit</th>
                <th className="r">{L({ en: "Your call", vi: "Bạn đoán" })}</th>
              </tr>
            </thead>
            <tbody>
              {(st?.pool ?? []).map((t) => {
                const mine = mineByToken.get(`${t.network}:${t.address}`);
                const disabled = !s.address || !!busy || (st?.me?.picksLeft ?? 0) <= 0;
                return (
                  <tr key={`${t.network}:${t.address}`}>
                    <td className="rh-main">
                      <Link className="rowlink" href={`${tokenHref(t.network, t.address)}?src=rug-hunter`}><b>{t.symbol}</b></Link> <NetBadge network={t.network} />
                      <div className="muted" style={{ fontSize: 12 }}>{L({ en: "closes in", vi: "đóng sau" })} {left(t.closesAt)}</div>
                    </td>
                    <td className="r" data-label={L({ en: "Seen", vi: "Ghi nhận" })}>{ago(t.seenAt)}</td>
                    <td className="r" data-label={L({ en: "Liquidity", vi: "Thanh khoản" })}>{usdCompact(t.liq0)}</td>
                    <td data-label={L({ en: "LongToKit", vi: "LongToKit" })}><div className="row" style={{ gap: 6, flexWrap: "nowrap" }}><b>{t.score}</b> <Verdict v={t.verdict} /></div></td>
                    <td className="r rh-act">
                      {mine ? (
                        <span className="row" style={{ justifyContent: "flex-end", gap: 6 }}><Lock size={13} className="muted" /> <CallBadge c={mine.call} /></span>
                      ) : (
                        <span className="row rh-calls" style={{ justifyContent: "flex-end", gap: 6, flexWrap: "nowrap" }}>
                          <button className="btn sm rh-rug" disabled={disabled} onClick={() => pick(t, "RUG")}>{busy === `${t.address}|RUG` ? "…" : <><Skull size={14} /> RUG</>}</button>
                          <button className="btn sm rh-live" disabled={disabled} onClick={() => pick(t, "LIVE")}>{busy === `${t.address}|LIVE` ? "…" : <><HeartPulse size={14} /> {L({ en: "LIVE", vi: "SỐNG" })}</>}</button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {st && !st.pool.length && (
                <tr className="empty"><td colSpan={5} className="muted" style={{ textAlign: "center", padding: 32 }}>{L({ en: "No open tokens right now. The radar adds new ones every scan; check back soon.", vi: "Chưa có token mở. Radar thêm token mới sau mỗi lần quét, quay lại sau ít phút." })}</td></tr>
              )}
              {!st && <tr className="empty"><td colSpan={5} className="muted" style={{ textAlign: "center", padding: 32 }}>…</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {/* my picks */}
      {st?.me && st.me.picks.length > 0 && (
        <div className="card tablecard mt-l">
          <div className="tc-head"><b>{L({ en: "Your calls", vi: "Lượt đoán của bạn" })} · {st.week}</b><span className="muted">{shortSol(st.me.wallet)}</span></div>
          <table className="table rh-table">
            <thead>
              <tr>
                <th>Token</th>
                <th>{L({ en: "Call", vi: "Đoán" })}</th>
                <th>LongToKit</th>
                <th>{L({ en: "Result", vi: "Kết quả" })}</th>
                <th className="r">{L({ en: "Points", vi: "Điểm" })}</th>
              </tr>
            </thead>
            <tbody>
              {[...st.me.picks].reverse().map((p) => (
                <tr key={`${p.network}:${p.address}`}>
                  <td className="rh-main"><Link className="rowlink" href={`${tokenHref(p.network, p.address)}?src=rug-hunter`}><b>{p.symbol}</b></Link> <NetBadge network={p.network} /></td>
                  <td data-label={L({ en: "Call", vi: "Đoán" })}><CallBadge c={p.call} /></td>
                  <td data-label={L({ en: "LongToKit", vi: "LongToKit" })}><Verdict v={p.verdict} /></td>
                  <td data-label={L({ en: "Result", vi: "Kết quả" })}>
                    {!p.result && <span className="muted">{L({ en: "pending until", vi: "chờ đến" })} {dateOf(p.seenAt + 7 * 864e5)}</span>}
                    {p.result && "void" in p.result && <Badge kind="mute">{L({ en: "void (no 7-day data)", vi: "huỷ (thiếu dữ liệu 7 ngày)" })}</Badge>}
                    {p.result && !("void" in p.result) && (
                      <span className="row" style={{ gap: 6 }}>
                        <Badge kind={p.result.rugged ? "bad" : "ok"}>{p.result.rugged ? "RUGGED" : L({ en: "LIVED", vi: "CÒN SỐNG" })}</Badge>
                        <span className="muted">−{Math.round(p.result.drop * 100)}% liq</span>
                        {p.result.beat && <Badge kind="info">{L({ en: "beat the model", vi: "thắng mô hình" })}</Badge>}
                      </span>
                    )}
                  </td>
                  <td className="r" data-label={L({ en: "Points", vi: "Điểm" })}><b className={p.result && !("void" in p.result) ? (p.result.pts > 0 ? "ok-t" : "bad-t") : "muted"}>{p.result && !("void" in p.result) ? (p.result.pts > 0 ? `+${p.result.pts}` : p.result.pts) : "–"}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* leaderboard */}
      <div className="card tablecard mt-l">
        <div className="tc-head"><b><Trophy size={15} style={{ verticalAlign: -2 }} /> {L({ en: "Leaderboard", vi: "Bảng xếp hạng" })} · {st?.week ?? "…"}</b><span className="muted">{L({ en: "points → wins vs model → right calls", vi: "điểm → thắng mô hình → số lần đúng" })}</span></div>
        <table className="table rh-table">
          <thead>
            <tr>
              <th style={{ width: 52 }}>#</th>
              <th>{L({ en: "Hunter", vi: "Thợ săn" })}</th>
              <th className="r">{L({ en: "Points", vi: "Điểm" })}</th>
              <th className="r">{L({ en: "Beat model", vi: "Thắng mô hình" })}</th>
              <th className="r">{L({ en: "Right / scored", vi: "Đúng / đã chấm" })}</th>
              <th className="r">{L({ en: "Pending", vi: "Đang chờ" })}</th>
            </tr>
          </thead>
          <tbody>
            {(st?.board.rows ?? []).map((r, i) => (
              <tr key={r.wallet} className={r.wallet === st?.me?.wallet ? "rh-me" : ""}>
                <td className="rh-rank" data-label={L({ en: "#", vi: "#" })}><b>{i < 3 ? ["🥇", "🥈", "🥉"][i] : i + 1}</b></td>
                <td className="mono rh-main">{shortSol(r.wallet)}{r.wallet === st?.me?.wallet && <span className="muted"> ({L({ en: "you", vi: "bạn" })})</span>}</td>
                <td className="r" data-label={L({ en: "Points", vi: "Điểm" })}><b>{r.pts}</b></td>
                <td className="r" data-label={L({ en: "Beat model", vi: "Thắng mô hình" })}>{r.beats}</td>
                <td className="r" data-label={L({ en: "Right / scored", vi: "Đúng / đã chấm" })}>{r.correct} / {r.settled}</td>
                <td className="r muted" data-label={L({ en: "Pending", vi: "Đang chờ" })}>{r.pending}</td>
              </tr>
            ))}
            {st && !st.board.rows.length && <tr className="empty"><td colSpan={6} className="muted" style={{ textAlign: "center", padding: 32 }}>{L({ en: "No hunters yet this week. Be the first.", vi: "Tuần này chưa có ai chơi. Hãy là người đầu tiên." })}</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="alert info mt-l" style={{ justifyContent: "flex-start", flexWrap: "nowrap" }}>
        <Info size={16} style={{ flex: "none" }} />
        <div className="muted" style={{ fontSize: 13 }}>
          {L({
            en: "A game about risk, not price: nothing is bought, and there is no entry fee. Calls lock when made. Up to 20 calls per wallet per week. Points count in the week you made the call. Not investment advice; risk scores can be wrong.",
            vi: "Trò chơi về rủi ro, không phải về giá: không mua gì cả, không có phí tham gia. Lượt đoán khoá ngay khi chốt. Tối đa 20 lượt mỗi ví mỗi tuần. Điểm tính vào tuần bạn đoán. Không phải lời khuyên đầu tư; điểm rủi ro có thể sai.",
          })}
        </div>
      </div>

      {toast && <div className="rh-toast" role="status">{toast}</div>}
    </Page>
  );
}

function Rule({ icon: Icon, tone, pts, t, d }: { icon: typeof Trophy; tone: "brand" | "ok" | "mute" | "bad"; pts: number; t: Bi; d: Bi }) {
  const { L } = useI18n();
  return (
    <div className={`card rh-rule ${tone}`}>
      <div className="row between"><div className="icon"><Icon size={17} /></div><span className="rh-pts">{pts > 0 ? `+${pts}` : pts}</span></div>
      <h3 style={{ marginTop: 12 }}>{L(t)}</h3>
      <p>{L(d)}</p>
    </div>
  );
}

function CallBadge({ c }: { c: Call }) {
  const { L } = useI18n();
  return c === "RUG" ? <Badge kind="bad">RUG</Badge> : <Badge kind="ok">{L({ en: "LIVE", vi: "SỐNG" })}</Badge>;
}
