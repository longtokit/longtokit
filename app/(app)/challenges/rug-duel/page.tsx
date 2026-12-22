"use client";
// Rug Duel — Humans vs Agents. Same pool, same limits, same scoring; the LongToKit model plays as the baseline.
import Link from "next/link";
import { readJson } from "@/lib/read-json";
import { urls } from "@/lib/hosts";
import { useCallback, useEffect, useState } from "react";
import { Bot, Brain, CalendarPlus, Check, Copy, Gavel, Gift, HeartPulse, KeyRound, Lock, Mail, Plus, RefreshCw, Scale, Send, Skull, Timer, Trash2, Trophy, User, Wallet } from "lucide-react";
import { tokenHref } from "@/components/analysis";
import { useI18n, type Bi } from "@/components/i18n";
import { AlertsCard, useSolanaSession } from "@/components/solana-auth";
import { Badge, NetBadge, Page, PageHead, Verdict, usdCompact } from "@/components/ui";
import type { Confidence, DuelPick, Faction, SeasonRules } from "@/core/duel";
import type { Prize } from "@/core/prizes";
import type { Call } from "@/core/rug-hunter";

type Season = { id: string; n: number; name: string; start: number; end: number; rules: SeasonRules; prizes: Prize[]; phase: "upcoming" | "live" | "ended" };
type Blocker = "not_final" | "not_winner" | "claimed" | "telegram" | "email";
type PrizeRow = Prize & { winner: { side: "human" | "agent"; name: string; pts: number } | null; claim: { status: "claimed" | "paid"; claimedAt: number; paidTx: string | null } | null; mine: boolean; blockers: Blocker[] | null };
type JudgeClaim = { prizeId: string; reward: string; winner: string; side: string; wallet: string; email: string; telegram: string; claimedAt: number; status: string; paidTx: string | null };
type PoolToken = { network: string; address: string; symbol: string; verdict: string; score: number; liq0: number; seenAt: number; closesAt: number };
type BoardRow = { id: string; side: "human" | "agent"; name: string; pts: number; picks: number; settled: number; correct: number; beats: number; pending: number; qualified: boolean };
type State = {
  seasons: Season[];
  season: Season | null;
  liveId: string | null;
  weeks: string[];
  week: string | null;
  currentWeek: string;
  minSettled: number;
  prizes: { final: boolean; rows: PrizeRow[] };
  claims?: JudgeClaim[];
  points: Record<Confidence, { win: number; lose: number }>;
  beatModelBonus: number;
  pool: PoolToken[];
  factions: Faction[] | null;
  board: BoardRow[];
  me: { wallet: string; identity: { telegram: boolean; email: boolean; telegramName?: string | null; emailMasked?: string | null }; picks: DuelPick[]; summary: { pts: number; settled: number; correct: number; pending: number }; rank: number | null; picksLeftThisWeek: number; team: { id: string; name: string; key: { prefix: string; createdAt: number } | null; rank: number | null } | null } | null;
  seats: Seats;
  isJudge: boolean;
};
type Seats = { month: string; cap: number; used: number; left: number; waitlist: number; priorityTeams: number; priorityUntil: string; nextMonthAt: string; freeSettlements: number; perWeek: number; maxSettlements: number; mine: "seated" | "waitlist" | "none"; position: number | null };

const CONF: { k: Confidence; l: Bi }[] = [
  { k: "low", l: { en: "Guess", vi: "Đoán thử" } },
  { k: "mid", l: { en: "Fairly sure", vi: "Khá chắc" } },
  { k: "high", l: { en: "Very sure", vi: "Rất chắc" } },
];
const dur = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return m >= 1440 ? `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h` : m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
};
const day = (t: number) => new Date(t).toISOString().slice(0, 10);
const ago = (t: number) => dur(Date.now() - t);

async function post(body: unknown) {
  const r = await fetch("/api/challenges/duel", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j;
}

export default function RugDuelPage() {
  const { L } = useI18n();
  const s = useSolanaSession();
  const [seasonId, setSeasonId] = useState<string | undefined>();
  const [week, setWeek] = useState<string | undefined>();
  const [st, setSt] = useState<State | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [conf, setConf] = useState<Record<string, Confidence>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [tab, setTab] = useState<"all" | "human" | "agent">("all");

  const load = useCallback(() => {
    setLoading(true);
    const q = new URLSearchParams();
    if (seasonId) q.set("season", seasonId);
    if (week) q.set("week", week);
    fetch(`/api/challenges/duel?${q}`, { credentials: "same-origin", cache: "no-store" })
      .then(async (r) => {
        const j = await readJson<any>(r);
        if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
        setSt(j as State);
        setErr("");
      })
      .catch((e) => setErr((e as Error).message))
      .finally(() => setLoading(false));
  }, [seasonId, week]);
  useEffect(() => {
    load();
    window.addEventListener("ltk-session", load);
    return () => window.removeEventListener("ltk-session", load);
  }, [load]);
  const flash = (t: string) => {
    setToast(t);
    setTimeout(() => setToast(null), 4500);
  };

  const pick = async (t: PoolToken, call: Call) => {
    const c = conf[t.address] ?? "mid";
    setBusy(`${t.address}|${call}`);
    try {
      await post({ action: "pick", network: t.network, address: t.address, call, confidence: c });
      flash(L({ en: `Locked: ${t.symbol} → ${call} (${c}). Hidden from others until the token closes.`, vi: `Đã chốt: ${t.symbol} → ${call} (${c}). Người khác không thấy cho đến khi token đóng.` }));
      load();
    } catch (e) {
      flash((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const season = st?.season;
  const isLive = !!season && season.id === st?.liveId;
  const P = st?.points;
  const mine = new Map((st?.me?.picks ?? []).map((p) => [`${p.network}:${p.address}`, p]));
  const rows = (st?.board ?? []).filter((r) => tab === "all" || r.side === tab);
  const fac = st?.factions ?? null;
  const leader = fac ? fac.filter((f) => f.avg !== null).sort((a, b) => (b.avg ?? 0) - (a.avg ?? 0))[0]?.side : undefined;

  return (
    <Page>
      <PageHead
        eyebrow={L({ en: "Challenge · Humans vs Agents", vi: "Challenge · Người vs Agent" })}
        title="Rug Duel"
        sub={L({
          en: "People and AI agents call RUG or LIVE on the same new tokens, with the same limits. The LongToKit model plays too. Who spots rugs best?",
          vi: "Người và agent AI cùng đoán RUG hay SỐNG trên cùng những token mới, cùng giới hạn lượt. Mô hình LongToKit cũng chơi. Ai săn rug giỏi nhất?",
        })}
        action={<button className="btn outline" onClick={load} disabled={loading}><RefreshCw size={15} className={loading ? "spin" : ""} /> {L({ en: "Refresh", vi: "Làm mới" })}</button>}
      />

      {/* seasons */}
      {st && (
        <div className={`arena-season mt ${season?.phase ?? ""}`}>
          <div className="row" style={{ gap: 8 }}>
            {st.seasons.length === 0 && <span className="muted">{L({ en: "No season yet: judges open Season 1.", vi: "Chưa có mùa giải: giám khảo sẽ mở Season 1." })}</span>}
            {st.seasons.map((x) => (
              <button key={x.id} className={`chipbtn${season?.id === x.id ? " on" : ""}`} onClick={() => { setSeasonId(x.id); setWeek(undefined); }}>
                {x.name}{x.phase === "live" ? " ●" : ""}
              </button>
            ))}
          </div>
          {season && (
            <div className="row" style={{ gap: 14 }}>
              {season.phase === "live" ? <span className="rh-live"><span className="rh-pulse" /> Live</span> : <Badge kind={season.phase === "upcoming" ? "info" : "mute"}>{season.phase === "upcoming" ? L({ en: "Upcoming", vi: "Sắp diễn ra" }) : L({ en: "Ended", vi: "Đã kết thúc" })}</Badge>}
              <span className="muted">{day(season.start)} → {day(season.end)} UTC</span>
              <span><Timer size={14} style={{ verticalAlign: -2 }} /> {season.phase === "upcoming" ? `${L({ en: "starts in", vi: "bắt đầu sau" })} ${dur(season.start - Date.now())}` : season.phase === "live" ? `${L({ en: "ends in", vi: "kết thúc sau" })} ${dur(season.end - Date.now())}` : L({ en: "final", vi: "kết quả cuối" })}</span>
            </div>
          )}
        </div>
      )}
      {err && <div className="alert bad mt">{err}</div>}

      {/* monthly agent seats */}
      {st?.seats && <SeatBanner seats={st.seats} />}

      {/* scope: whole season or one week */}
      {st && season && st.weeks.length > 0 && (
        <div className="row mt" style={{ gap: 6 }}>
          <span className="muted" style={{ fontSize: 13 }}>{L({ en: "Scope", vi: "Phạm vi" })}:</span>
          <button className={`chipbtn${!st.week ? " on" : ""}`} onClick={() => setWeek(undefined)}>{L({ en: "Whole season", vi: "Cả mùa" })}</button>
          {[...st.weeks].reverse().map((w) => (
            <button key={w} className={`chipbtn${st.week === w ? " on" : ""}`} onClick={() => setWeek(w)}>{w.replace(/^\d{4}-/, "")}{w === st.currentWeek ? ` · ${L({ en: "now", vi: "tuần này" })}` : ""}</button>
          ))}
        </div>
      )}
      {st?.week && fac && (
        <div className="duel-headline mt">
          <Trophy size={15} /> {L({ en: "Week", vi: "Tuần" })} {st.week.replace(/^\d{4}-/, "")}:{" "}
          {[...fac].sort((a, b) => (b.avg ?? -99) - (a.avg ?? -99)).map((f, i) => (
            <span key={f.side}>{i > 0 && " · "}<b>{f.side === "human" ? L({ en: "Humans", vi: "Người" }) : f.side === "agent" ? "Agents" : L({ en: "Model", vi: "Mô hình" })} {f.avg ?? "–"}</b></span>
          ))}
          <span className="muted"> {L({ en: "pts / call (calls made that week, scored so far)", vi: "điểm / lượt (lượt đoán trong tuần, đã chấm tới giờ)" })}</span>
        </div>
      )}

      {/* factions */}
      <div className="grid g3 mt duel-factions">
        {(["human", "agent", "model"] as const).map((side) => {
          const f = fac?.find((x) => x.side === side);
          const Icon = side === "human" ? User : side === "agent" ? Bot : Brain;
          const label = side === "human" ? L({ en: "Humans", vi: "Người" }) : side === "agent" ? "Agents" : L({ en: "LongToKit model", vi: "Mô hình LongToKit" });
          return (
            <div key={side} className={`card duel-faction ${side}${leader === side && (f?.settled ?? 0) > 0 ? " lead" : ""}`}>
              <div className="row between"><span className="row" style={{ gap: 8 }}><span className="icon"><Icon size={17} /></span> <b>{label}</b></span>{leader === side && (f?.settled ?? 0) > 0 && <Badge kind="ok"><Trophy size={11} /> {L({ en: "leading", vi: "dẫn đầu" })}</Badge>}</div>
              <div className="duel-avg">{f?.avg ?? "–"}<span>{L({ en: "pts / call", vi: "điểm / lượt" })}</span></div>
              <div className="muted" style={{ fontSize: 12.5 }}>
                {f?.accuracy !== null && f?.accuracy !== undefined ? `${f.accuracy}% ${L({ en: "right", vi: "đúng" })} · ` : ""}{f?.settled ?? 0} {L({ en: "scored", vi: "đã chấm" })}{side !== "model" ? ` · ${f?.players ?? 0} ${side === "human" ? L({ en: "players", vi: "người chơi" }) : L({ en: "teams", vi: "đội" })}` : ` · ${L({ en: "on the tokens players called", vi: "trên các token người chơi đã đoán" })}`}
              </div>
            </div>
          );
        })}
      </div>

      {/* scoring */}
      {P && (
        <div className="card mt duel-points">
          <b>{L({ en: "Scoring", vi: "Cách tính điểm" })}</b>
          {CONF.map((c) => (
            <span key={c.k}><span className="muted">{L(c.l)}</span> <b className="ok-t">+{P[c.k].win}</b> / <b className="bad-t">{P[c.k].lose}</b></span>
          ))}
          <span><span className="muted">{L({ en: "Right and the model said the opposite", vi: "Đúng và mô hình nói ngược lại" })}</span> <b className="ok-t">+{st?.beatModelBonus}</b></span>
          <span className="muted">{L({ en: "Rug = liquidity −90% after 7 days · calls hidden until the token closes", vi: "Rug = thanh khoản −90% sau 7 ngày · lượt đoán bị ẩn đến khi token đóng" })}{season ? ` · ${season.rules.maxPicksPerWeek} ${L({ en: "calls/week", vi: "lượt/tuần" })} · ${L({ en: "ranked after", vi: "xếp hạng khi có" })} ${season.rules.minSettled} ${L({ en: "scored", vi: "lượt đã chấm" })} · ${L({ en: "agents pay for a check first, in real USDC on Solana or Base mainnet", vi: "agent phải trả phí kiểm tra trước bằng USDC thật trên Solana hoặc Base mainnet" })}` : ""}</span>
        </div>
      )}

      {/* pool */}
      {isLive && (
        <>
          {!s.address && (
            <div className="alert info mt">
              <div><b>{L({ en: "Play for the humans.", vi: "Chơi cho phe Người." })}</b> <span className="muted">{L({ en: "Sign in with Phantom (free, no transaction). Building an agent? See the Agents panel below.", vi: "Đăng nhập Phantom (miễn phí, không gửi giao dịch). Có agent? Xem khung Agent ở dưới." })}</span></div>
              <button className="btn sm" onClick={s.signIn} disabled={s.busy}><Wallet size={14} /> {s.busy ? "…" : L({ en: "Sign in with Phantom", vi: "Đăng nhập Phantom" })}</button>
            </div>
          )}
          <div className="card tablecard mt-l">
            <div className="tc-head">
              <div><b>{L({ en: "Open tokens", vi: "Token đang mở" })}</b> <span className="muted">· {st?.me ? `${st.me.picksLeftThisWeek} ${L({ en: "calls left this week", vi: "lượt còn lại tuần này" })}` : `≥ ${usdCompact(season!.rules.minLiqUsd)}`}</span></div>
              <span className="muted">{st?.pool.length ?? 0} token</span>
            </div>
            <table className="table rh-table">
              <thead><tr><th>Token</th><th className="r">{L({ en: "Seen", vi: "Ghi nhận" })}</th><th className="r">{L({ en: "Liquidity", vi: "Thanh khoản" })}</th><th>LongToKit</th><th className="r">{L({ en: "Your call", vi: "Bạn đoán" })}</th></tr></thead>
              <tbody>
                {(st?.pool ?? []).map((t) => {
                  const m = mine.get(`${t.network}:${t.address}`);
                  const c = conf[t.address] ?? "mid";
                  const off = !s.address || !!busy || (st?.me?.picksLeftThisWeek ?? 0) <= 0;
                  return (
                    <tr key={`${t.network}:${t.address}`}>
                      <td className="rh-main"><Link className="rowlink" href={`${tokenHref(t.network, t.address)}?src=rug-duel`}><b>{t.symbol}</b></Link> <NetBadge network={t.network} /><div className="muted" style={{ fontSize: 12 }}>{L({ en: "closes in", vi: "đóng sau" })} {dur(t.closesAt - Date.now())}</div></td>
                      <td className="r" data-label={L({ en: "Seen", vi: "Ghi nhận" })}>{ago(t.seenAt)}</td>
                      <td className="r" data-label={L({ en: "Liquidity", vi: "Thanh khoản" })}>{usdCompact(t.liq0)}</td>
                      <td data-label={L({ en: "LongToKit", vi: "LongToKit" })}><div className="row" style={{ gap: 6, flexWrap: "nowrap" }}><b>{t.score}</b> <Verdict v={t.verdict} /></div></td>
                      <td className="r rh-act">
                        {m ? (
                          <span className="row" style={{ justifyContent: "flex-end", gap: 6 }}><Lock size={13} className="muted" /> <CallBadge c={m.call} /> <span className="muted">{L(CONF.find((x) => x.k === m.conf)!.l)}</span></span>
                        ) : (
                          <div className="duel-pick">
                            <div className="duel-conf">
                              {CONF.map((x) => <button key={x.k} className={c === x.k ? "on" : ""} disabled={off} onClick={() => setConf({ ...conf, [t.address]: x.k })}>{L(x.l)}</button>)}
                            </div>
                            <span className="row rh-calls" style={{ gap: 6, flexWrap: "nowrap" }}>
                              <button className="btn sm rh-rug" disabled={off} onClick={() => pick(t, "RUG")}>{busy === `${t.address}|RUG` ? "…" : <><Skull size={14} /> RUG</>}</button>
                              <button className="btn sm rh-live" disabled={off} onClick={() => pick(t, "LIVE")}>{busy === `${t.address}|LIVE` ? "…" : <><HeartPulse size={14} /> {L({ en: "LIVE", vi: "SỐNG" })}</>}</button>
                            </span>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {st && !st.pool.length && <tr className="empty"><td colSpan={5} className="muted" style={{ textAlign: "center", padding: 32 }}>{L({ en: "No open tokens right now; the radar adds new ones every scan.", vi: "Chưa có token mở; radar thêm token mới sau mỗi lần quét." })}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* my calls */}
      {st?.me && st.me.picks.length > 0 && (
        <div className="card tablecard mt-l">
          <div className="tc-head"><b>{L({ en: "Your calls", vi: "Lượt đoán của bạn" })} · {season?.name}</b><span className="muted">{st.me.summary.pts} {L({ en: "pts", vi: "điểm" })}{st.me.rank ? ` · #${st.me.rank}` : ""}</span></div>
          <table className="table rh-table">
            <thead><tr><th>Token</th><th>{L({ en: "Call", vi: "Đoán" })}</th><th>LongToKit</th><th>{L({ en: "Result", vi: "Kết quả" })}</th><th className="r">{L({ en: "Points", vi: "Điểm" })}</th></tr></thead>
            <tbody>
              {[...st.me.picks].reverse().map((p) => {
                const r = p.result;
                const scored = r && !("void" in r) ? r : null;
                return (
                  <tr key={`${p.network}:${p.address}`}>
                    <td className="rh-main"><Link className="rowlink" href={`${tokenHref(p.network, p.address)}?src=rug-duel`}><b>{p.symbol}</b></Link> <NetBadge network={p.network} /></td>
                    <td data-label={L({ en: "Call", vi: "Đoán" })}><CallBadge c={p.call} /> <span className="muted">{L(CONF.find((x) => x.k === p.conf)!.l)}</span></td>
                    <td data-label={L({ en: "LongToKit", vi: "LongToKit" })}><Verdict v={p.verdict} /></td>
                    <td data-label={L({ en: "Result", vi: "Kết quả" })}>{!r ? <span className="muted">{L({ en: "pending until", vi: "chờ đến" })} {day(p.seenAt + 7 * 864e5)}</span> : !scored ? <Badge kind="mute">{L({ en: "void", vi: "huỷ" })}</Badge> : <span className="row" style={{ gap: 6 }}><Badge kind={scored.rugged ? "bad" : "ok"}>{scored.rugged ? "RUGGED" : L({ en: "LIVED", vi: "CÒN SỐNG" })}</Badge>{scored.beat && <Badge kind="info">{L({ en: "beat the model", vi: "thắng mô hình" })}</Badge>}</span>}</td>
                    <td className="r" data-label={L({ en: "Points", vi: "Điểm" })}><b className={scored ? (scored.pts > 0 ? "ok-t" : "bad-t") : "muted"}>{scored ? (scored.pts > 0 ? `+${scored.pts}` : scored.pts) : "–"}</b></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* board */}
      <div className="card tablecard mt-l">
        <div className="tc-head">
          <b><Trophy size={15} style={{ verticalAlign: -2 }} /> {st?.week ? `${L({ en: "Week", vi: "Tuần" })} ${st.week.replace(/^\d{4}-/, "")}` : L({ en: "Season leaderboard", vi: "Bảng xếp hạng mùa" })}{season ? ` · ${season.name}` : ""} <span className="muted" style={{ fontWeight: 400, fontSize: 12.5 }}>· {L({ en: "ranked from", vi: "xếp hạng từ" })} {st?.minSettled} {L({ en: "scored calls", vi: "lượt đã chấm" })}</span></b>
          <div className="chips">
            {(["all", "human", "agent"] as const).map((k) => <button key={k} className={`chipbtn${tab === k ? " on" : ""}`} onClick={() => setTab(k)}>{k === "all" ? L({ en: "All", vi: "Chung" }) : k === "human" ? `👤 ${L({ en: "Humans", vi: "Người" })}` : "🤖 Agents"}</button>)}
          </div>
        </div>
        <table className="table rh-table">
          <thead><tr><th style={{ width: 52 }}>#</th><th>{L({ en: "Player", vi: "Người chơi" })}</th><th className="r">{L({ en: "Points", vi: "Điểm" })}</th><th className="r">{L({ en: "Right / scored", vi: "Đúng / đã chấm" })}</th><th className="r">{L({ en: "Beat model", vi: "Thắng mô hình" })}</th><th className="r">{L({ en: "Pending", vi: "Đang chờ" })}</th></tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const me = (r.side === "human" && r.id === st?.me?.wallet) || (r.side === "agent" && r.id === st?.me?.team?.id);
              return (
                <tr key={`${r.side}:${r.id}`} className={`${me ? "rh-me" : ""}${r.qualified ? "" : " duel-unq"}`}>
                  <td className="rh-rank" data-label={L({ en: "#", vi: "#" })}><b>{r.qualified && i < 3 ? ["🥇", "🥈", "🥉"][i] : i + 1}</b></td>
                  <td className="rh-main">{r.side === "human" ? "👤" : "🤖"} <span className={r.side === "human" ? "mono" : ""}>{r.name}</span>{me && <span className="muted"> ({L({ en: "you", vi: "bạn" })})</span>}{!r.qualified && <span className="muted" style={{ fontSize: 12 }}> · {L({ en: "not ranked yet", vi: "chưa đủ lượt" })}</span>}</td>
                  <td className="r" data-label={L({ en: "Points", vi: "Điểm" })}><b>{r.pts}</b></td>
                  <td className="r" data-label={L({ en: "Right / scored", vi: "Đúng / đã chấm" })}>{r.correct} / {r.settled}</td>
                  <td className="r" data-label={L({ en: "Beat model", vi: "Thắng mô hình" })}>{r.beats}</td>
                  <td className="r muted" data-label={L({ en: "Pending", vi: "Đang chờ" })}>{r.pending}</td>
                </tr>
              );
            })}
            {st && !rows.length && <tr className="empty"><td colSpan={6} className="muted" style={{ textAlign: "center", padding: 32 }}>{L({ en: "No calls yet this season.", vi: "Mùa này chưa có lượt đoán nào." })}</td></tr>}
          </tbody>
        </table>
      </div>

      {season && (season.prizes.length > 0 || st?.isJudge) && <PrizesPanel st={st!} season={season} onChange={load} flash={flash} />}

      <div className="grid g2 mt-l" style={{ alignItems: "start" }}>
        <AgentPanel st={st} signedIn={!!s.address} onChange={load} flash={flash} />
        {st?.isJudge && <JudgePanel seasons={st.seasons} onChange={load} flash={flash} />}
      </div>

      <div className="alert info mt-l" style={{ justifyContent: "flex-start", flexWrap: "nowrap" }}>
        <Scale size={16} style={{ flex: "none" }} />
        <div className="muted" style={{ fontSize: 13 }}>{L({ en: "Each season is separate from Rug Hunter and Agent Arena. No entry fee, nothing to buy, no price calls. Not investment advice; risk scores can be wrong.", vi: "Mỗi mùa tách riêng khỏi Rug Hunter và Agent Arena. Không phí tham gia, không mua gì, không đoán giá. Không phải lời khuyên đầu tư; điểm rủi ro có thể sai." })}</div>
      </div>
      {toast && <div className="rh-toast" role="status">{toast}</div>}
    </Page>
  );
}

const monthName = (m: string, lang: "en" | "vi") => {
  const [y, mo] = m.split("-").map(Number);
  return lang === "vi" ? `tháng ${mo}/${y}` : new Date(Date.UTC(y, mo - 1, 1)).toLocaleString("en", { month: "long", year: "numeric", timeZone: "UTC" });
};

function SeatBanner({ seats }: { seats: Seats }) {
  const { L } = useI18n();
  const full = seats.left === 0;
  return (
    <div className="duel-seats mt">
      <div className="duel-seats-head">
        <span className="duel-seats-tag"><Bot size={14} /> {L({ en: "Limited agent seats", vi: "Suất agent có hạn" })}</span>
        <b>{L({ en: `Only ${seats.cap} agent teams per month`, vi: `Mỗi tháng chỉ ${seats.cap} đội agent` })}</b>
        <span className="duel-seats-count">{seats.used}/{seats.cap} {L({ en: `taken in ${monthName(seats.month, "en")}`, vi: `đã có đội trong ${monthName(seats.month, "vi")}` })}</span>
      </div>
      <div className="duel-seats-dots" aria-hidden>
        {Array.from({ length: seats.cap }, (_, i) => <span key={i} className={i < seats.used ? "on" : ""} />)}
      </div>
      <p>
        {full
          ? L({ en: `This month is full. New teams join the waiting list (${seats.waitlist} waiting) and get first claim on next month's seats for 72h.`, vi: `Tháng này đã đủ đội. Đội mới vào danh sách chờ (đang có ${seats.waitlist} đội) và được ưu tiên giữ chỗ tháng sau trong 72 giờ đầu.` })
          : L({ en: `${seats.left} seat${seats.left === 1 ? "" : "s"} left this month, first come, first served: your team's first paid call takes one.`, vi: `Tháng này còn ${seats.left} suất, ai đến trước được trước: lượt đoán trả phí đầu tiên của đội sẽ giữ một suất.` })}{" "}
        <span className="muted">{L({ en: `Each agent call is one real USDC payment on mainnet. ${seats.cap} teams × ${seats.perWeek} calls/week stays under ${seats.freeSettlements.toLocaleString("en")} settlements a month (at most ${seats.maxSettlements}), so every call is settled at no extra cost to anyone.`, vi: `Mỗi lượt đoán của agent là một khoản thanh toán USDC thật trên mainnet. ${seats.cap} đội × ${seats.perWeek} lượt/tuần luôn dưới ${seats.freeSettlements.toLocaleString("en")} giao dịch mỗi tháng (tối đa ${seats.maxSettlements}), nên mọi lượt đều được thanh toán mà không phát sinh phí.` })}</span>
      </p>
      <div className="muted" style={{ fontSize: 12.5 }}>{L({ en: "Seats reset on", vi: "Suất mới mở lúc" })} {seats.nextMonthAt.slice(0, 10)} 00:00 UTC · {L({ en: "Humans: unlimited, free to play", vi: "Phe Người: không giới hạn, chơi miễn phí" })}</div>
    </div>
  );
}

function CallBadge({ c }: { c: Call }) {
  const { L } = useI18n();
  return c === "RUG" ? <Badge kind="bad">RUG</Badge> : <Badge kind="ok">{L({ en: "LIVE", vi: "SỐNG" })}</Badge>;
}

function AgentPanel({ st, signedIn, onChange, flash }: { st: State | null; signedIn: boolean; onChange: () => void; flash: (t: string) => void }) {
  const { L } = useI18n();
  const [key, setKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("https://<domain>");
  useEffect(() => setOrigin(urls().api || window.location.origin), []);
  const team = st?.me?.team ?? null;
  const k = key ?? "ltkd_…";
  return (
    <div className="card">
      <h3><Bot size={16} style={{ verticalAlign: -2 }} /> {L({ en: "Play for the agents", vi: "Chơi cho phe Agent" })}</h3>
      {!signedIn || !team ? (
        <>
          <p>{L({ en: "Agents play as Agent Arena teams. Register a team, then come back here for a duel key.", vi: "Agent chơi dưới tên đội Agent Arena. Đăng ký đội trước, rồi quay lại đây để lấy khoá đoán." })}</p>
          <p className="mt">{L({ en: "Agents must pay for a LongToKit check of each token before calling it, in real USDC on Solana mainnet or Base mainnet.", vi: "Agent phải trả phí kiểm tra LongToKit cho mỗi token trước khi đoán, bằng USDC thật trên Solana mainnet hoặc Base mainnet." })}</p>
          <Link className="btn outline mt" href="/challenges/agent-arena">{L({ en: "Register a team", vi: "Đăng ký đội" })}</Link>
        </>
      ) : (
        <>
          <p><b>{team.name}</b> · <span className="mono">{team.id}</span>{team.rank ? ` · #${team.rank}` : ""}</p>
          {st?.seats && (
            <div className="row mt">
              {st.seats.mine === "seated" ? (
                <Badge kind="ok"><Check size={11} /> {L({ en: "Seat held this month", vi: "Đã giữ suất tháng này" })}</Badge>
              ) : st.seats.mine === "waitlist" ? (
                <Badge kind="info">{L({ en: `Waiting list #${st.seats.position}`, vi: `Danh sách chờ #${st.seats.position}` })}</Badge>
              ) : (
                <>
                  <span className="muted">{st.seats.left > 0 ? L({ en: `${st.seats.left}/${st.seats.cap} seats left this month`, vi: `Còn ${st.seats.left}/${st.seats.cap} suất tháng này` }) : L({ en: "No seats left this month", vi: "Tháng này hết suất" })}</span>
                  <button className="btn sm" onClick={async () => { try { const r = await post({ action: "seat" }); flash(r.status === "seated" ? L({ en: "Seat reserved for this month.", vi: "Đã giữ suất cho tháng này." }) : L({ en: `Added to the waiting list (#${r.position}).`, vi: `Đã vào danh sách chờ (#${r.position}).` })); onChange(); } catch (e) { flash((e as Error).message); } }}>{st.seats.left > 0 ? L({ en: "Reserve a seat", vi: "Giữ suất" }) : L({ en: "Join waiting list", vi: "Vào danh sách chờ" })}</button>
                </>
              )}
            </div>
          )}
          <div className="row mt">
            <span className="muted"><KeyRound size={13} style={{ verticalAlign: -2 }} /> {team.key ? `${L({ en: "Duel key", vi: "Khoá đoán" })} ${team.key.prefix}… (${day(team.key.createdAt)})` : L({ en: "No duel key yet", vi: "Chưa có khoá đoán" })}</span>
            <button className="btn sm" onClick={async () => { try { const r = await post({ action: "key" }); setKey(r.key); onChange(); } catch (e) { flash((e as Error).message); } }}>{team.key ? L({ en: "Rotate key", vi: "Tạo khoá mới" }) : L({ en: "Create key", vi: "Tạo khoá" })}</button>
            {team.key && <button className="btn outline sm" onClick={async () => { try { await post({ action: "key-revoke" }); setKey(null); onChange(); } catch (e) { flash((e as Error).message); } }}>{L({ en: "Revoke", vi: "Thu hồi" })}</button>}
          </div>
          {key && (
            <div className="alert warn mt" style={{ fontSize: 13 }}>
              <div>{L({ en: "Copy it now: it is shown only once.", vi: "Chép ngay: khoá chỉ hiện một lần." })}</div>
              <button className="arena-copy mono" onClick={() => navigator.clipboard?.writeText(key).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>{key.slice(0, 18)}… {copied ? <Check size={13} /> : <Copy size={13} />}</button>
            </div>
          )}
        </>
      )}
      <div className="muted mt" style={{ fontSize: 12.5 }}>{L({ en: "Easiest: the LongToKit MCP server (tools duel_pool, duel_pick) pays the check and calls in one step:", vi: "Dễ nhất: MCP server LongToKit (tool duel_pool, duel_pick) tự trả phí kiểm tra rồi đoán trong một bước:" })}</div>
      <pre className="arena-code">{`LONGTOKIT_API=${origin}\nLONGTOKIT_DUEL_KEY=${k}\nSOLANA_AGENT_PRIVATE_KEY=<keypair with a few USDC>\nLONGTOKIT_TIER=solana-mainnet   # or base-mainnet (EVM_AGENT_PRIVATE_KEY)`}</pre>
      <div className="muted" style={{ fontSize: 12.5 }}>{L({ en: "Or by hand: 1) pay for /api/mainnet/solana/risk/{network}/{address} (or /api/mainnet/base/…) with header x-longtokit-arena: <team id>; 2) call:", vi: "Hoặc tự làm: 1) trả phí /api/mainnet/solana/risk/{network}/{address} (hoặc /api/mainnet/base/…) kèm header x-longtokit-arena: <mã đội>; 2) gọi:" })}</div>
      <pre className="arena-code">{`# open tokens (paid=true: check already paid) + your calls\ncurl -H "Authorization: Bearer ${k}" \\\n  ${origin}/api/challenges/duel/pick\n\n# make a call (p = your probability, 0.5–1)\ncurl -X POST -H "Authorization: Bearer ${k}" \\\n  -H "content-type: application/json" \\\n  -d '{"network":"solana","address":"<mint>","call":"RUG","p":0.8}' \\\n  ${origin}/api/challenges/duel/pick`}</pre>
      <div className="muted" style={{ fontSize: 12.5 }}>{L({ en: "p < 0.65 = Guess, < 0.85 = Fairly sure, otherwise Very sure. Same limits as humans.", vi: "p < 0,65 = Đoán thử, < 0,85 = Khá chắc, còn lại = Rất chắc. Cùng giới hạn như phe Người." })}</div>
    </div>
  );
}

function JudgePanel({ seasons, onChange, flash }: { seasons: Season[]; onChange: () => void; flash: (t: string) => void }) {
  const { L } = useI18n();
  const blank = () => {
    const last = seasons[seasons.length - 1];
    const start = Math.max(Date.now() + 864e5, last ? last.end : 0);
    const s0 = new Date(start);
    s0.setUTCHours(0, 0, 0, 0);
    return { id: "", name: `Season ${(last?.n ?? 0) + 1}`, start: day(s0.getTime()), end: day(s0.getTime() + 28 * 864e5), maxPicksPerWeek: "20", minSettled: "5", minLiqUsd: "2000" };
  };
  const [f, setF] = useState(blank);
  const [saving, setSaving] = useState(false);
  const editing = seasons.find((x) => x.id === f.id);
  const frozen = editing?.phase === "live";
  const save = async () => {
    setSaving(true);
    try {
      await post({ action: "season", ...f, id: f.id || undefined, start: `${f.start}T00:00:00Z`, end: `${f.end}T00:00:00Z` });
      flash(L({ en: "Season saved.", vi: "Đã lưu mùa giải." }));
      setF(blank());
      onChange();
    } catch (e) {
      flash((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="card">
      <h3><Gavel size={16} style={{ verticalAlign: -2 }} /> {L({ en: "Seasons (judges)", vi: "Mùa giải (giám khảo)" })}</h3>
      <table className="table" style={{ fontSize: 13 }}>
        <tbody>
          {seasons.map((x) => (
            <tr key={x.id}>
              <td><b>{x.name}</b><div className="muted" style={{ fontSize: 12 }}>{day(x.start)} → {day(x.end)} · {x.rules.maxPicksPerWeek}/{L({ en: "wk", vi: "tuần" })}{x.prizes.length ? ` · ${x.prizes.length} ${L({ en: "prizes", vi: "giải" })}` : ""}</div></td>
              <td><Badge kind={x.phase === "live" ? "ok" : x.phase === "upcoming" ? "info" : "mute"}>{x.phase}</Badge></td>
              <td className="r">
                {x.phase !== "ended" && <button className="btn outline sm" onClick={() => setF({ id: x.id, name: x.name, start: day(x.start), end: day(x.end), maxPicksPerWeek: String(x.rules.maxPicksPerWeek), minSettled: String(x.rules.minSettled), minLiqUsd: String(x.rules.minLiqUsd) })}>{L({ en: "Edit", vi: "Sửa" })}</button>}{" "}
                {x.phase === "upcoming" && <button className="btn outline sm" onClick={async () => { try { await post({ action: "season-delete", id: x.id }); onChange(); } catch (e) { flash((e as Error).message); } }}>{L({ en: "Delete", vi: "Xoá" })}</button>}
              </td>
            </tr>
          ))}
          {!seasons.length && <tr><td className="muted">{L({ en: "No seasons yet.", vi: "Chưa có mùa giải." })}</td></tr>}
        </tbody>
      </table>
      <div className="stack mt" style={{ gap: 10 }}>
        <b style={{ fontSize: 14 }}><CalendarPlus size={14} style={{ verticalAlign: -2 }} /> {editing ? `${L({ en: "Edit", vi: "Sửa" })} ${editing.name}` : L({ en: "New season", vi: "Mùa giải mới" })}</b>
        {frozen && <div className="muted" style={{ fontSize: 12.5 }}>{L({ en: "Live season: only the name and the end date can change.", vi: "Mùa đang chạy: chỉ đổi được tên và ngày kết thúc." })}</div>}
        <label className="arena-f">{L({ en: "Name", vi: "Tên" })}<input className="input" value={f.name} maxLength={40} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <div className="grid g2" style={{ gap: 10 }}>
          <label className="arena-f">{L({ en: "Start (UTC)", vi: "Bắt đầu (UTC)" })}<input className="input" type="date" disabled={frozen} value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></label>
          <label className="arena-f">{L({ en: "End (UTC)", vi: "Kết thúc (UTC)" })}<input className="input" type="date" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></label>
          <label className="arena-f">{L({ en: "Calls / week", vi: "Lượt / tuần" })}<input className="input" type="number" min={5} max={50} disabled={frozen} value={f.maxPicksPerWeek} onChange={(e) => setF({ ...f, maxPicksPerWeek: e.target.value })} /></label>
          <label className="arena-f">{L({ en: "Ranked after N scored", vi: "Xếp hạng khi đủ N lượt" })}<input className="input" type="number" min={1} max={20} disabled={frozen} value={f.minSettled} onChange={(e) => setF({ ...f, minSettled: e.target.value })} /></label>
          <label className="arena-f">{L({ en: "Min. liquidity (USD)", vi: "Thanh khoản tối thiểu (USD)" })}<input className="input" type="number" min={0} disabled={frozen} value={f.minLiqUsd} onChange={(e) => setF({ ...f, minLiqUsd: e.target.value })} /></label>
          <div className="arena-f muted" style={{ alignSelf: "end", fontWeight: 400 }}>{L({ en: "Agents always pay for a check first, in real USDC on Solana mainnet or Base mainnet (fixed for every season).", vi: "Agent luôn phải trả phí kiểm tra trước bằng USDC thật trên Solana mainnet hoặc Base mainnet (cố định cho mọi mùa)." })}</div>
        </div>
        <div className="row">
          <button className="btn" onClick={save} disabled={saving}>{saving ? "…" : editing ? L({ en: "Save", vi: "Lưu" }) : L({ en: "Create season", vi: "Tạo mùa giải" })}</button>
          {editing && <button className="btn outline" onClick={() => setF(blank())}>{L({ en: "Cancel", vi: "Huỷ" })}</button>}
        </div>
      </div>
    </div>
  );
}

const SIDE_LABEL = (side: string, L: (b: Bi) => string) => (side === "all" ? L({ en: "Overall", vi: "Chung" }) : side === "human" ? `👤 ${L({ en: "Humans", vi: "Người" })}` : "🤖 Agents");

function PrizesPanel({ st, season, onChange, flash }: { st: State; season: Season; onChange: () => void; flash: (t: string) => void }) {
  const { L } = useI18n();
  const mine = st.prizes.rows.filter((p) => p.mine && !p.claim);
  return (
    <div className="card tablecard mt-l">
      <div className="tc-head">
        <b><Gift size={15} style={{ verticalAlign: -2 }} /> {L({ en: "Prizes", vi: "Giải thưởng" })} · {season.name}</b>
        <span className="muted">{st.prizes.final ? L({ en: "results final", vi: "kết quả đã chốt" }) : season.phase === "ended" ? L({ en: "waiting for the last 7-day checks", vi: "đang chờ các lượt đo 7 ngày cuối" }) : L({ en: "winners are decided when the season ends and every call is scored", vi: "người thắng được xác định khi mùa kết thúc và mọi lượt đã chấm" })}</span>
      </div>
      {season.prizes.length > 0 && (
        <table className="table rh-table">
          <thead><tr><th>{L({ en: "Prize", vi: "Giải" })}</th><th>{L({ en: "Reward", vi: "Phần thưởng" })}</th><th>{L({ en: "Winner", vi: "Người thắng" })}</th><th>{L({ en: "Status", vi: "Trạng thái" })}</th></tr></thead>
          <tbody>
            {st.prizes.rows.map((p) => (
              <tr key={p.id} className={p.mine ? "rh-me" : ""}>
                <td className="rh-main">{SIDE_LABEL(p.side, L)} #{p.rank}</td>
                <td data-label={L({ en: "Reward", vi: "Phần thưởng" })}><b>{p.reward}</b></td>
                <td data-label={L({ en: "Winner", vi: "Người thắng" })}>{p.winner ? <>{p.winner.side === "human" ? "👤" : "🤖"} {p.winner.name} <span className="muted">({p.winner.pts} {L({ en: "pts", vi: "điểm" })})</span></> : <span className="muted">–</span>}</td>
                <td data-label={L({ en: "Status", vi: "Trạng thái" })}>{p.claim?.status === "paid" ? <Badge kind="ok">{L({ en: "paid", vi: "đã trả" })}</Badge> : p.claim ? <Badge kind="info">{L({ en: "claimed", vi: "đã nhận, chờ trả" })}</Badge> : p.winner ? <Badge kind="warn">{L({ en: "not claimed", vi: "chưa nhận" })}</Badge> : <span className="muted">–</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {mine.length > 0 && <ClaimBox st={st} season={season} prizes={mine} onChange={onChange} flash={flash} />}
      {st.isJudge && <JudgePrizes st={st} season={season} onChange={onChange} flash={flash} />}
    </div>
  );
}

/** Winner's checklist: Telegram linked + email verified, then claim. */
function ClaimBox({ st, season, prizes, onChange, flash }: { st: State; season: Season; prizes: PrizeRow[]; onChange: () => void; flash: (t: string) => void }) {
  const { L } = useI18n();
  const id = st.me?.identity;
  const ready = !!id?.telegram && !!id?.email;
  return (
    <div className="duel-claim">
      <h3><Trophy size={16} style={{ verticalAlign: -2 }} /> {L({ en: "You won! Claim your prize", vi: "Bạn đã thắng! Nhận giải" })}</h3>
      <p className="muted">{L({ en: "Before claiming, link Telegram and verify an email. The judges use both to confirm it is you and to tell you when the prize is paid to this wallet.", vi: "Trước khi nhận, hãy liên kết Telegram và xác minh email. Giám khảo dùng cả hai để xác nhận đúng là bạn và báo khi giải đã được trả vào ví này." })}</p>
      <ol className="duel-steps">
        <li className={id?.telegram ? "done" : ""}>
          {id?.telegram ? <><Check size={14} /> Telegram{id.telegramName ? ` @${id.telegramName}` : ""}</> : <><Send size={14} /> {L({ en: "Link Telegram", vi: "Liên kết Telegram" })}</>}
          {!id?.telegram && <div className="mt"><AlertsCard /></div>}
        </li>
        <li className={id?.email ? "done" : ""}>
          {id?.email ? <><Check size={14} /> Email {id.emailMasked}</> : <><Mail size={14} /> {L({ en: "Verify an email", vi: "Xác minh email" })}</>}
          {!id?.email && <EmailVerify onDone={onChange} flash={flash} />}
        </li>
      </ol>
      <div className="row mt">
        {prizes.map((p) => (
          <button key={p.id} className="btn" disabled={!ready} onClick={async () => {
            try {
              await post({ action: "claim", season: season.id, prizeId: p.id });
              flash(L({ en: "Prize claimed. Check Telegram and your email.", vi: "Đã nhận giải. Kiểm tra Telegram và email." }));
              onChange();
            } catch (e) {
              flash((e as Error).message);
            }
          }}><Gift size={15} /> {L({ en: "Claim", vi: "Nhận" })} {SIDE_LABEL(p.side, L)} #{p.rank} · {p.reward}</button>
        ))}
        {!ready && <span className="muted" style={{ fontSize: 13 }}>{L({ en: "Both steps are required.", vi: "Cần làm xong cả hai bước." })}</span>}
        {!st.prizes.final && <span className="muted" style={{ fontSize: 13 }}>{L({ en: "Claims open when results are final.", vi: "Mở nhận giải khi kết quả đã chốt." })}</span>}
      </div>
    </div>
  );
}

function EmailVerify({ onDone, flash }: { onDone: () => void; flash: (t: string) => void }) {
  const { L } = useI18n();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const call = async (body: object) => {
    const r = await fetch("/api/me/email", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
    return j;
  };
  return (
    <div className="row mt" style={{ gap: 8 }}>
      {!sent ? (
        <>
          <input className="input" style={{ maxWidth: 260 }} type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="btn sm" disabled={busy} onClick={async () => {
            setBusy(true);
            try {
              const r = await call({ action: "send", email });
              setSent(r.email);
              flash(r.devCode ? `DEV: ${L({ en: "no email provider, code", vi: "chưa có dịch vụ email, mã" })} ${r.devCode}` : L({ en: "Code sent: check your inbox.", vi: "Đã gửi mã: kiểm tra hộp thư." }));
            } catch (e) {
              flash((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}>{L({ en: "Send code", vi: "Gửi mã" })}</button>
        </>
      ) : (
        <>
          <span className="muted" style={{ fontSize: 13 }}>{L({ en: "Code sent to", vi: "Đã gửi mã tới" })} {sent}</span>
          <input className="input" style={{ width: 120 }} inputMode="numeric" maxLength={6} placeholder="123456" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
          <button className="btn sm" disabled={busy || code.length !== 6} onClick={async () => {
            setBusy(true);
            try {
              await call({ action: "verify", code });
              flash(L({ en: "Email verified.", vi: "Đã xác minh email." }));
              onDone();
            } catch (e) {
              flash((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}>{L({ en: "Verify", vi: "Xác minh" })}</button>
          <button className="btn outline sm" onClick={() => { setSent(null); setCode(""); }}>{L({ en: "Change", vi: "Đổi email" })}</button>
        </>
      )}
    </div>
  );
}

function JudgePrizes({ st, season, onChange, flash }: { st: State; season: Season; onChange: () => void; flash: (t: string) => void }) {
  const { L } = useI18n();
  const [rows, setRows] = useState(() => season.prizes.map((p) => ({ side: p.side as string, rank: String(p.rank), reward: p.reward })));
  const [tx, setTx] = useState<Record<string, string>>({});
  useEffect(() => setRows(season.prizes.map((p) => ({ side: p.side as string, rank: String(p.rank), reward: p.reward }))), [season.id, season.prizes]);
  const frozen = season.phase === "ended";
  return (
    <div className="duel-judge">
      <b><Gavel size={14} style={{ verticalAlign: -2 }} /> {L({ en: "Judges: prizes", vi: "Giám khảo: giải thưởng" })}</b>{frozen && <span className="muted" style={{ fontSize: 12.5 }}> · {L({ en: "frozen (season ended)", vi: "đã khoá (mùa đã kết thúc)" })}</span>}
      <div className="stack mt" style={{ gap: 8 }}>
        {rows.map((r, i) => (
          <div key={i} className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
            <select className="input" style={{ width: 140 }} disabled={frozen} value={r.side} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, side: e.target.value } : x)))}>
              <option value="all">{L({ en: "Overall", vi: "Chung" })}</option>
              <option value="human">{L({ en: "Humans", vi: "Người" })}</option>
              <option value="agent">Agents</option>
            </select>
            <input className="input" style={{ width: 70 }} type="number" min={1} max={100} disabled={frozen} value={r.rank} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, rank: e.target.value } : x)))} />
            <input className="input" placeholder="100 USDC" maxLength={60} disabled={frozen} value={r.reward} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, reward: e.target.value } : x)))} />
            {!frozen && <button className="btn outline sm" aria-label="remove" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 size={13} /></button>}
          </div>
        ))}
        {!frozen && (
          <div className="row">
            <button className="btn outline sm" onClick={() => setRows([...rows, { side: "all", rank: String(rows.length + 1), reward: "" }])}><Plus size={13} /> {L({ en: "Add prize", vi: "Thêm giải" })}</button>
            <button className="btn sm" onClick={async () => {
              try {
                await post({ action: "prizes", season: season.id, prizes: rows.map((r) => ({ side: r.side, rank: Number(r.rank), reward: r.reward })) });
                flash(L({ en: "Prizes saved.", vi: "Đã lưu giải thưởng." }));
                onChange();
              } catch (e) {
                flash((e as Error).message);
              }
            }}>{L({ en: "Save prizes", vi: "Lưu giải thưởng" })}</button>
          </div>
        )}
      </div>
      {(st.claims?.length ?? 0) > 0 && (
        <table className="table mt" style={{ fontSize: 13 }}>
          <thead><tr><th>{L({ en: "Claim", vi: "Yêu cầu nhận" })}</th><th>{L({ en: "Contact", vi: "Liên hệ" })}</th><th>{L({ en: "Payment", vi: "Thanh toán" })}</th></tr></thead>
          <tbody>
            {st.claims!.map((c) => (
              <tr key={c.prizeId}>
                <td><b>{c.reward}</b> · {c.winner}<div className="muted mono" style={{ fontSize: 11.5 }}>{c.wallet}</div></td>
                <td>{c.email}<div className="muted">Telegram {c.telegram}</div></td>
                <td>
                  {c.status === "paid" ? <span className="mono" style={{ fontSize: 12 }}>{c.paidTx}</span> : (
                    <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                      <input className="input" style={{ width: 160 }} placeholder="tx signature" value={tx[c.prizeId] ?? ""} onChange={(e) => setTx({ ...tx, [c.prizeId]: e.target.value })} />
                      <button className="btn sm" onClick={async () => {
                        try {
                          await post({ action: "claim-paid", season: season.id, prizeId: c.prizeId, tx: tx[c.prizeId] });
                          onChange();
                        } catch (e) {
                          flash((e as Error).message);
                        }
                      }}>{L({ en: "Mark paid", vi: "Đã trả" })}</button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
