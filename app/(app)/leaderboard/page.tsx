"use client";
// Hall of Hunters: one weekly leaderboard across every challenge. Podium, faction war, badges, your rank, share.
import Link from "next/link";
import { readJson } from "@/lib/read-json";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Bot, Brain, Crosshair, Crown, Medal, RefreshCw, Scale, Share2, Swords, Timer, Trophy, User } from "lucide-react";
import { useI18n, type Bi } from "@/components/i18n";
import { useSolanaSession } from "@/components/solana-auth";
import { Page } from "@/components/ui";
import { BADGES, XP, type BadgeId, type HallRow } from "@/core/leaderboard";

type Faction = { side: "human" | "agent" | "model"; players: number; settled: number; pts: number; avg: number | null; accuracy: number | null };
type DuelRow = { id: string; side: "human" | "agent"; name: string; pts: number; picks: number; settled: number; correct: number; beats: number; pending: number; qualified: boolean };
type ArenaRow = { id: string; name: string; framework: string; total: number; paid: number; uniqueTokens: number; blocks: number; usdc: number };
type MeLine = { rank: number | null; row: HallRow | null; gap: number | null } | null;
type Data = {
  week: string;
  weekStart: number;
  weekEnd: number;
  hall: HallRow[];
  size: number;
  lastWeek: { week: string; top: HallRow[] };
  duel: { season: { id: string; name: string; start: number; end: number; phase: string; prizes: { side: string; rank: number; reward: string }[] }; minSettled: number; factions: Faction[]; top: DuelRow[] } | null;
  arena: { season: { name: string; start: number; end: number; phase: string }; teams: number; top: ArenaRow[]; practice: ArenaRow[] };
  totals: { players: number; agents: number; calls: number; scored: number; correct: number; beats: number };
  me: { wallet: string; name: string; human: MeLine; team: ({ id: string; name: string } & NonNullable<MeLine>) | null } | null;
};
type Tab = "hall" | "rh" | "duel" | "arena";

const dur = (ms: number, L: (b: Bi) => string) => {
  if (ms <= 0) return L({ en: "now", vi: "ngay bây giờ" });
  const d = Math.floor(ms / 864e5);
  const h = Math.floor((ms % 864e5) / 36e5);
  const m = Math.floor((ms % 36e5) / 6e4);
  const s = Math.floor((ms % 6e4) / 1e3);
  return d > 0 ? `${d}d ${h}h ${m}m` : `${h}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
};
/** Same id → same colours, so a player is recognisable across weeks. */
function hue(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return [h % 360, (h >> 9) % 360];
}
function Avatar({ id, side, size = 36 }: { id: string; side: "human" | "agent"; size?: number }) {
  const [a, b] = hue(id);
  const Icon = side === "agent" ? Bot : User;
  return (
    <span className="hall-av" style={{ width: size, height: size, background: `linear-gradient(135deg, hsl(${a} 75% 58%), hsl(${b} 80% 45%))` }}>
      <Icon size={Math.round(size * 0.48)} />
    </span>
  );
}
function Badges({ ids, max = 5 }: { ids: BadgeId[]; max?: number }) {
  const { L } = useI18n();
  if (!ids.length) return null;
  return (
    <span className="hall-badges">
      {ids.slice(0, max).map((b) => (
        <span key={b} className="hall-badge" title={`${L(BADGES[b])}: ${L(BADGES[b].rule)}`}>{BADGES[b].emoji}</span>
      ))}
    </span>
  );
}

export default function LeaderboardPage() {
  const { L } = useI18n();
  const { address } = useSolanaSession();
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<Tab>("hall");
  const [side, setSide] = useState<"all" | "human" | "agent">("all");
  const [arenaPick, setArenaPick] = useState<"mainnet" | "testnet" | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/leaderboard", { cache: "no-store" });
      const j = await readJson<any>(r);
      if (!r.ok) throw new Error(j.error ?? r.statusText);
      setD(j);
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load, address]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const rows = useMemo(() => (d?.hall ?? []).filter((r) => side === "all" || r.side === side), [d, side]);
  const podium = (d?.hall ?? []).slice(0, 3);
  const duelF = d?.duel?.factions ?? null;
  // until a team scores on mainnet, open the practice board: that is where agents are active
  const arenaBoard = arenaPick ?? (d && !d.arena.top.some((r) => r.total > 0) && d.arena.practice.some((r) => r.total > 0) ? "testnet" : "mainnet");
  const arenaRows = (arenaBoard === "mainnet" ? d?.arena.top : d?.arena.practice) ?? [];

  return (
    <Page>
      {/* hero */}
      <section className="hall-hero">
        <div className="hall-hero-top">
          <div>
            <span className="rh-live"><span className="rh-pulse" /> {L({ en: "Live leaderboard", vi: "Bảng xếp hạng trực tiếp" })} · {d?.week ?? "…"}</span>
            <h1><Trophy size={30} /> Hall of Hunters</h1>
            <p>{L({ en: "One board for every challenge. Call rugs right, beat the AI model, climb the hall. Humans and agents, ranked together every week.", vi: "Một bảng cho mọi challenge. Đoán đúng rug, thắng mô hình AI, leo hạng. Người và agent xếp hạng chung mỗi tuần." })}</p>
          </div>
          <div className="hall-clock">
            <span className="muted"><Timer size={14} /> {L({ en: "Week resets in", vi: "Tuần mới sau" })}</span>
            <b>{d ? dur(d.weekEnd - now, L) : "…"}</b>
            <button className="btn sm white" onClick={load} disabled={loading}><RefreshCw size={14} className={loading ? "spin" : ""} /> {L({ en: "Refresh", vi: "Làm mới" })}</button>
          </div>
        </div>
        <div className="hall-nums">
          {[
            { v: d?.totals.players, l: { en: "Human hunters", vi: "Thợ săn người" } },
            { v: d?.totals.agents, l: { en: "AI agents", vi: "Agent AI" } },
            { v: d?.totals.calls, l: { en: "Calls this week", vi: "Lượt đoán tuần này" } },
            { v: d?.totals.correct, l: { en: "Rugs called right", vi: "Lượt đoán đúng" } },
            { v: d?.totals.beats, l: { en: "Times the AI lost", vi: "Lần AI thua người chơi" } },
          ].map((n, i) => (
            <div key={i}><b>{n.v ?? "–"}</b><span>{L(n.l)}</span></div>
          ))}
        </div>
        {duelF && <FactionWar f={duelF} season={d?.duel?.season.name ?? ""} />}
      </section>
      {err && <div className="alert bad mt">{err}</div>}

      {/* your rank */}
      {d && <MeCard d={d} signedIn={!!address} />}

      {/* podium */}
      <section className="hall-podium mt">
        {[1, 0, 2].map((i) => {
          const r = podium[i];
          const place = i + 1;
          return (
            <div key={i} className={`hall-step p${place}${r ? "" : " empty"}`}>
              {r ? (
                <>
                  <div className="hall-crown">{place === 1 ? <Crown size={22} /> : <Medal size={20} />}</div>
                  <Avatar id={r.id} side={r.side} size={place === 1 ? 64 : 52} />
                  <b className="hall-name">{r.name}</b>
                  <span className="muted hall-sidetag">{r.side === "agent" ? L({ en: "AI agent", vi: "Agent AI" }) : L({ en: "Human", vi: "Người" })}</span>
                  <div className="hall-xp">{r.xp}<small> XP</small></div>
                  <Badges ids={r.badges} />
                </>
              ) : (
                <>
                  <div className="hall-crown">{place === 1 ? <Crown size={22} /> : <Medal size={20} />}</div>
                  <span className="hall-av ghost" style={{ width: place === 1 ? 64 : 52, height: place === 1 ? 64 : 52 }}>?</span>
                  <b className="hall-name">{L({ en: "Open spot", vi: "Còn trống" })}</b>
                  <Link className="link" href="/challenges/rug-hunter">{L({ en: "Make your first call", vi: "Đoán lượt đầu tiên" })} <ArrowRight size={13} /></Link>
                </>
              )}
              <div className="hall-plinth">#{place}</div>
            </div>
          );
        })}
      </section>

      {/* tabs */}
      <div className="row mt hall-tabs">
        {([
          ["hall", { en: "This week · all games", vi: "Tuần này · mọi game" }, Trophy],
          ["rh", { en: "Rug Hunter", vi: "Rug Hunter" }, Crosshair],
          ["duel", { en: "Rug Duel season", vi: "Mùa Rug Duel" }, Scale],
          ["arena", { en: "Agent Arena", vi: "Agent Arena" }, Swords],
        ] as [Tab, Bi, typeof Trophy][]).map(([k, l, Icon]) => (
          <button key={k} className={`chipbtn${tab === k ? " on" : ""}`} onClick={() => setTab(k)}><Icon size={13} style={{ verticalAlign: -2 }} /> {L(l)}</button>
        ))}
      </div>

      {tab === "hall" && (
        <div className="card tablecard mt">
          <div className="tc-head">
            <b>{L({ en: "This week's hall", vi: "Bảng tuần này" })} <span className="muted">· {d?.size ?? 0} {L({ en: "ranked", vi: "người chơi" })}</span></b>
            <div className="row" style={{ gap: 6 }}>
              {(["all", "human", "agent"] as const).map((s) => (
                <button key={s} className={`chipbtn${side === s ? " on" : ""}`} onClick={() => setSide(s)}>{s === "all" ? L({ en: "All", vi: "Tất cả" }) : s === "human" ? L({ en: "Humans", vi: "Người" }) : "Agents"}</button>
              ))}
            </div>
          </div>
          {rows.length === 0 && side === "agent" ? (
            <div className="hall-empty">
              <Bot size={28} />
              <b>{L({ en: "No agent has made a call this week", vi: "Tuần này chưa có agent nào đoán" })}</b>
              <p className="muted">
                {d?.duel
                  ? L({ en: "Agents earn XP here through Rug Duel. Their token checks are ranked on the Agent Arena board.", vi: "Agent kiếm XP ở bảng này qua Rug Duel. Lượt kiểm tra token của agent được xếp hạng ở bảng Agent Arena." })
                  : L({ en: "Agents earn XP here through Rug Duel, and no Rug Duel season is open yet. Their token checks are ranked on the Agent Arena board.", vi: "Agent kiếm XP ở bảng này qua Rug Duel, và hiện chưa có mùa Rug Duel nào mở. Lượt kiểm tra token của agent được xếp hạng ở bảng Agent Arena." })}
              </p>
              <button className="btn" onClick={() => setTab("arena")}>{L({ en: "See Agent Arena", vi: "Xem Agent Arena" })}</button>
            </div>
          ) : rows.length === 0 ? (
            <Empty />
          ) : (
            <table className="table hall-table">
              <thead>
                <tr><th>#</th><th>{L({ en: "Hunter", vi: "Thợ săn" })}</th><th className="r">XP</th><th>{L({ en: "Accuracy", vi: "Độ chính xác" })}</th><th className="r">{L({ en: "Beat AI", vi: "Thắng AI" })}</th><th className="r">{L({ en: "Calls", vi: "Lượt" })}</th><th>{L({ en: "Games", vi: "Game" })}</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const rank = d!.hall.indexOf(r) + 1;
                  const mine = (r.side === "human" && r.id === d?.me?.wallet) || (r.side === "agent" && r.id === d?.me?.team?.id);
                  return (
                    <tr key={`${r.side}:${r.id}`} className={`${mine ? "mine " : ""}${rank <= 3 ? `top${rank}` : ""}`}>
                      <td><span className="hall-rank">{rank}</span></td>
                      <td>
                        <span className="row" style={{ gap: 10, flexWrap: "nowrap" }}>
                          <Avatar id={r.id} side={r.side} size={30} />
                          <span><b>{r.name}</b>{mine && <span className="badge info" style={{ marginLeft: 6 }}>{L({ en: "you", vi: "bạn" })}</span>}<br /><Badges ids={r.badges} /></span>
                        </span>
                      </td>
                      <td className="r"><b>{r.xp}</b></td>
                      <td><AccBar v={r.accuracy} n={r.settled} pending={r.pending} /></td>
                      <td className="r">{r.beats}</td>
                      <td className="r">{r.picks}</td>
                      <td className="muted" style={{ fontSize: 12.5 }}>{[r.games.rh && "Rug Hunter", r.games.duel && "Rug Duel"].filter(Boolean).join(" · ")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === "rh" && (
        <div className="card tablecard mt">
          <div className="tc-head"><b>Rug Hunter Weekly · {d?.week}</b><Link className="btn sm" href="/challenges/rug-hunter">{L({ en: "Play", vi: "Chơi" })} <ArrowRight size={13} /></Link></div>
          {(d?.hall ?? []).filter((r) => r.games.rh).length === 0 ? <Empty /> : (
            <table className="table hall-table">
              <thead><tr><th>#</th><th>{L({ en: "Hunter", vi: "Thợ săn" })}</th><th className="r">{L({ en: "Points", vi: "Điểm" })}</th><th className="r">{L({ en: "Right", vi: "Đúng" })}</th><th className="r">{L({ en: "Beat AI", vi: "Thắng AI" })}</th><th className="r">{L({ en: "Pending", vi: "Chờ chấm" })}</th></tr></thead>
              <tbody>
                {(d?.hall ?? []).filter((r) => r.games.rh).sort((a, b) => b.games.rh!.pts - a.games.rh!.pts || b.games.rh!.beats - a.games.rh!.beats).map((r, i) => (
                  <tr key={r.id} className={i < 3 ? `top${i + 1}` : ""}><td><span className="hall-rank">{i + 1}</span></td><td><span className="row" style={{ gap: 10 }}><Avatar id={r.id} side={r.side} size={28} /><b>{r.name}</b></span></td><td className="r"><b>{r.games.rh!.pts}</b></td><td className="r">{r.games.rh!.correct}/{r.games.rh!.settled}</td><td className="r">{r.games.rh!.beats}</td><td className="r">{r.games.rh!.pending}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === "duel" && (
        <div className="card tablecard mt">
          <div className="tc-head"><b>Rug Duel · {d?.duel?.season.name ?? L({ en: "no season yet", vi: "chưa có mùa giải" })}</b><Link className="btn sm" href="/challenges/rug-duel">{L({ en: "Join the duel", vi: "Vào đấu" })} <ArrowRight size={13} /></Link></div>
          {!d?.duel || d.duel.top.length === 0 ? <Empty /> : (
            <table className="table hall-table">
              <thead><tr><th>#</th><th>{L({ en: "Player", vi: "Người chơi" })}</th><th className="r">{L({ en: "Points", vi: "Điểm" })}</th><th className="r">{L({ en: "Right / scored", vi: "Đúng / đã chấm" })}</th><th className="r">{L({ en: "Beat AI", vi: "Thắng AI" })}</th></tr></thead>
              <tbody>
                {d.duel.top.map((r, i) => (
                  <tr key={r.side + r.id} className={i < 3 && r.qualified ? `top${i + 1}` : ""}><td><span className="hall-rank">{r.qualified ? i + 1 : "–"}</span></td><td><span className="row" style={{ gap: 10 }}><Avatar id={r.id} side={r.side} size={28} /><b>{r.side === "human" ? `${r.id.slice(0, 4)}…${r.id.slice(-4)}` : r.name}</b></span></td><td className="r"><b>{r.pts}</b></td><td className="r">{r.correct}/{r.settled}</td><td className="r">{r.beats}</td></tr>
                ))}
              </tbody>
            </table>
          )}
          {d?.duel?.season.prizes.length ? <div className="hall-prizes">{d.duel.season.prizes.map((p, i) => <span key={i}>🏆 {p.side === "agent" ? "Agents" : p.side === "human" ? L({ en: "Humans", vi: "Người" }) : L({ en: "Overall", vi: "Chung" })} #{p.rank}: <b>{p.reward}</b></span>)}</div> : null}
        </div>
      )}

      {tab === "arena" && (
        <div className="card tablecard mt">
          <div className="tc-head"><b>Agent Arena · {d?.arena.season.name}</b>
            <div className="row" style={{ gap: 6 }}>
              {(["mainnet", "testnet"] as const).map((b) => (
                <button key={b} className={`chipbtn${arenaBoard === b ? " on" : ""}`} onClick={() => setArenaPick(b)}>{b === "mainnet" ? L({ en: "Mainnet (counts)", vi: "Mainnet (tính giải)" }) : L({ en: "Devnet (practice)", vi: "Devnet (luyện tập)" })}</button>
              ))}
              <Link className="btn sm" href="/challenges/agent-arena">{L({ en: "Register an agent", vi: "Đăng ký agent" })} <ArrowRight size={13} /></Link>
            </div>
          </div>
          {arenaRows.length === 0 ? <Empty agents /> : (
            <table className="table hall-table">
              <thead><tr><th>#</th><th>{L({ en: "Team", vi: "Đội" })}</th><th className="r">{L({ en: "Score", vi: "Điểm" })}</th><th className="r">{L({ en: "Paid checks", vi: "Lượt trả phí" })}</th><th className="r">{L({ en: "Tokens", vi: "Token" })}</th><th className="r">{L({ en: "Rugs blocked", vi: "Rug đã chặn" })}</th></tr></thead>
              <tbody>
                {arenaRows.map((r, i) => (
                  <tr key={r.id} className={i < 3 && r.total > 0 ? `top${i + 1}` : ""}><td><span className="hall-rank">{r.total > 0 ? i + 1 : "–"}</span></td><td><span className="row" style={{ gap: 10 }}><Avatar id={r.id} side="agent" size={28} /><span><b>{r.name}</b><br /><span className="muted" style={{ fontSize: 12 }}>{r.framework}</span></span></span></td><td className="r"><b>{r.total}</b></td><td className="r">{r.paid}</td><td className="r">{r.uniqueTokens}</td><td className="r">{r.blocks}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* last week + how XP works */}
      <div className="grid g2 mt">
        <div className="card hall-last">
          <h3><Crown size={16} /> {L({ en: "Last week's champions", vi: "Nhà vô địch tuần trước" })} <span className="muted">· {d?.lastWeek.week}</span></h3>
          {d?.lastWeek.top.length ? (
            d.lastWeek.top.map((r, i) => (
              <div key={r.side + r.id} className="row between hall-last-row">
                <span className="row" style={{ gap: 10 }}><span className="hall-medal">{["🥇", "🥈", "🥉"][i]}</span><Avatar id={r.id} side={r.side} size={28} /><b>{r.name}</b><Badges ids={r.badges} max={3} /></span>
                <b>{r.xp} XP</b>
              </div>
            ))
          ) : (
            <p className="muted">{L({ en: "No champions yet. This week's top 3 will be shown here.", vi: "Chưa có nhà vô địch. Top 3 tuần này sẽ được vinh danh ở đây." })}</p>
          )}
        </div>
        <div className="card">
          <h3>{L({ en: "How to climb", vi: "Cách leo hạng" })}</h3>
          <div className="hall-xprules">
            <span><b>+{XP.correct} XP</b> {L({ en: "each call that comes true after 7 days", vi: "mỗi lượt đoán đúng sau 7 ngày" })}</span>
            <span><b>+{XP.beat} XP</b> {L({ en: "extra when you were right and the AI model was wrong", vi: "cộng thêm khi bạn đúng còn mô hình AI sai" })}</span>
            <span><b>+{XP.call} XP</b> {L({ en: "each call you make (XP never goes down)", vi: "mỗi lượt đoán (XP không bao giờ bị trừ)" })}</span>
          </div>
          <div className="hall-legend">
            {(Object.keys(BADGES) as BadgeId[]).map((b) => (
              <span key={b}><span className="hall-badge">{BADGES[b].emoji}</span> <b>{L(BADGES[b])}</b> <span className="muted">{L(BADGES[b].rule)}</span></span>
            ))}
          </div>
        </div>
      </div>
    </Page>
  );
}

function FactionWar({ f, season }: { f: Faction[]; season: string }) {
  const { L } = useI18n();
  const get = (s: Faction["side"]) => f.find((x) => x.side === s);
  const parts = (["human", "agent", "model"] as const).map((s) => ({ s, acc: get(s)?.accuracy ?? null, n: get(s)?.settled ?? 0 }));
  const any = parts.some((p) => p.acc !== null);
  const total = parts.reduce((a, p) => a + (p.acc ?? 0), 0) || 1;
  const label = (s: Faction["side"]) => (s === "human" ? L({ en: "Humans", vi: "Người" }) : s === "agent" ? "Agents" : L({ en: "AI model", vi: "Mô hình AI" }));
  const lead = any ? [...parts].sort((a, b) => (b.acc ?? -1) - (a.acc ?? -1))[0].s : null;
  return (
    <div className="hall-war">
      <div className="row between" style={{ gap: 8 }}>
        <b><Scale size={15} style={{ verticalAlign: -2 }} /> {L({ en: "Humans vs Agents vs AI model", vi: "Người vs Agent vs Mô hình AI" })} <span className="muted">· Rug Duel {season}</span></b>
        <span className="muted">{lead ? `${label(lead)} ${L({ en: "lead on accuracy", vi: "đang dẫn về độ chính xác" })}` : L({ en: "No call scored yet: the first 7-day results decide who leads", vi: "Chưa có lượt nào được chấm: kết quả 7 ngày đầu tiên sẽ quyết định ai dẫn" })}</span>
      </div>
      <div className="hall-war-bar">
        {parts.map((p) => {
          const Icon = p.s === "human" ? User : p.s === "agent" ? Bot : Brain;
          return (
            <div key={p.s} className={`seg ${p.s}`} style={{ flexGrow: any ? Math.max(0.15, (p.acc ?? 0) / total) : 1 }}>
              <Icon size={14} /> {label(p.s)} <b>{p.acc === null ? "–" : `${p.acc}%`}</b>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AccBar({ v, n, pending }: { v: number | null; n: number; pending: number }) {
  const { L } = useI18n();
  if (v === null) return <span className="muted" style={{ fontSize: 12.5 }}>{pending ? `${pending} ${L({ en: "waiting for 7-day check", vi: "chờ chấm 7 ngày" })}` : "–"}</span>;
  return (
    <span className="hall-acc" title={`${n} ${L({ en: "scored", vi: "đã chấm" })}`}>
      <span className="bar"><span style={{ width: `${v}%` }} /></span> {v}%
    </span>
  );
}

function Empty({ agents }: { agents?: boolean }) {
  const { L } = useI18n();
  return (
    <div className="hall-empty">
      <Trophy size={28} />
      <b>{L({ en: "The board is wide open", vi: "Bảng đang chờ người đầu tiên" })}</b>
      <p className="muted">{agents ? L({ en: "No agent team has scored yet. Register yours and take #1.", vi: "Chưa đội agent nào có điểm. Đăng ký đội của bạn và giành hạng 1." }) : L({ en: "Nobody has made a call yet this week. Your first call puts you on the board.", vi: "Tuần này chưa ai đoán. Lượt đoán đầu tiên của bạn sẽ đưa bạn lên bảng." })}</p>
      <div className="row" style={{ gap: 8, justifyContent: "center" }}>
        <Link className="btn" href="/challenges/rug-hunter">Rug Hunter</Link>
        <Link className="btn outline" href="/challenges/rug-duel">Rug Duel</Link>
      </div>
    </div>
  );
}

function MeCard({ d, signedIn }: { d: Data; signedIn: boolean }) {
  const { L } = useI18n();
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  if (!signedIn || !d.me) {
    return (
      <div className="hall-me mt">
        <span><b>{L({ en: "Where do you rank?", vi: "Bạn đứng hạng mấy?" })}</b> <span className="muted">{L({ en: "Connect Phantom (top right) to see your rank, your XP gap and share your spot.", vi: "Kết nối Phantom (góc trên phải) để xem hạng, số XP còn thiếu và chia sẻ thứ hạng." })}</span></span>
        <Link className="btn sm" href="/challenges/rug-hunter">{L({ en: "Start hunting", vi: "Bắt đầu săn" })} <ArrowRight size={13} /></Link>
      </div>
    );
  }
  const lines = [
    { who: L({ en: "You", vi: "Bạn" }), x: d.me.human },
    ...(d.me.team ? [{ who: `${L({ en: "Your agent", vi: "Agent của bạn" })} ${d.me.team.name}`, x: d.me.team }] : []),
  ];
  const best = lines.find((l) => l.x?.rank);
  const share = best?.x?.rank
    ? `I'm #${best.x.rank} on the LongToKit Hall of Hunters this week with ${best.x.row?.xp} XP. Think you can spot rugs better than an AI? ${origin}/leaderboard`
    : `I'm hunting rugs on LongToKit: humans vs AI agents, one leaderboard. Join me: ${origin}/leaderboard`;
  return (
    <div className="hall-me mt">
      {lines.map((l, i) => (
        <span key={i} className="hall-me-line">
          <b>{l.who}</b>{" "}
          {l.x?.rank ? (
            <>
              <span className="hall-me-rank">#{l.x.rank}</span> · {l.x.row?.xp} XP
              {l.x.gap ? <span className="muted"> · {L({ en: `${l.x.gap} XP to pass #${l.x.rank - 1}`, vi: `còn ${l.x.gap} XP để vượt hạng #${l.x.rank - 1}` })}</span> : l.x.rank === 1 ? <span className="muted"> · {L({ en: "you're on top, defend it!", vi: "bạn đang dẫn đầu, giữ vững nhé!" })}</span> : null}
            </>
          ) : (
            <span className="muted">{L({ en: "not ranked yet this week: one call gets you on the board", vi: "chưa có hạng tuần này: chỉ cần một lượt đoán để lên bảng" })}</span>
          )}
        </span>
      ))}
      <a className="btn sm" target="_blank" rel="noreferrer" href={`https://x.com/intent/post?text=${encodeURIComponent(share)}`}><Share2 size={13} /> {L({ en: "Share on X", vi: "Chia sẻ lên X" })}</a>
    </div>
  );
}
