"use client";
import { rugcheckBucket } from "@/core/second-opinion";
import Link from "next/link";
import { ArrowRight, ShieldAlert, ShieldCheck } from "lucide-react";
import type { RiskResult, TokenSnapshot } from "@/core/risk";
import type { SanityResult } from "@/core/sanity";
import { Badge, fmt, usd, usdCompact, Verdict } from "./ui";
import { WatchButton } from "./watch-button";
import { normAddr } from "@/core/networks";
import { useI18n } from "./i18n";

export type Analysis = {
  snapshot: TokenSnapshot & { source: string };
  risk: RiskResult;
  sanity: SanityResult & { applicable?: boolean };
  chainlinkEthUsd: { value: number; source: string; updatedAt?: number; live?: boolean };
};

export function decision(a: Analysis) {
  const buy = a.risk.verdict === "SAFE" && (a.sanity.ok || a.sanity.applicable === false);
  return { buy, riskBad: a.risk.verdict !== "SAFE", gapBad: !a.sanity.ok && a.sanity.applicable !== false };
}

export const tokenHref = (network: string, address: string) => `/t/${network}/${normAddr(network, address)}`;

export function DecisionCard({ a, link = true }: { a: Analysis; link?: boolean }) {
  const { t } = useI18n();
  const d = decision(a);
  const why = [
    d.riskBad ? `${t("an.risk")} ${a.risk.score}/100` : null,
    d.gapBad ? `${t("an.gap")} ${fmt(a.sanity.deviationBps / 100, 1)}%` : null,
  ].filter(Boolean);
  return (
    <div className="card" style={{ borderColor: d.buy ? "rgb(var(--ok) / .35)" : "rgb(var(--bad) / .35)", background: d.buy ? "rgb(var(--ok-soft) / .45)" : "rgb(var(--bad-soft) / .45)" }}>
      <div className="row between">
        <div className="row" style={{ gap: 14 }}>
          <div className="icon" style={{ width: 48, height: 48, background: "white", color: d.buy ? "rgb(var(--ok))" : "rgb(var(--bad))" }}>
            {d.buy ? <ShieldCheck size={26} /> : <ShieldAlert size={26} />}
          </div>
          <div>
            <div className="muted">{t("an.decisionFor")} {a.snapshot.symbol}</div>
            <div style={{ fontSize: 26, fontWeight: 600, letterSpacing: "-0.02em" }}>{d.buy ? t("an.safe") : t("an.unsafe")}</div>
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div className="muted">{d.buy ? t("an.guardPass") : why.join(" · ")}</div>
          <div className="muted">{t("an.data")}: {a.snapshot.source.replace(" (live)", "")}</div>
          {link && (
            <div className="row" style={{ justifyContent: "flex-end", marginTop: 8 }}>
              <WatchButton network={a.snapshot.network} address={a.snapshot.address} symbol={a.snapshot.symbol} size="sm" />
            </div>
          )}
          {link && (
            <Link href={tokenHref(a.snapshot.network, a.snapshot.address)} className="link row" style={{ gap: 4, justifyContent: "flex-end", marginTop: 4 }}>
              {t("an.openPage")} <ArrowRight size={14} />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export function FlagChips({ flags, max }: { flags: string[]; max?: number }) {
  const { flag, flagWhy } = useI18n();
  const shown = max ? flags.slice(0, max) : flags;
  return (
    <>
      {shown.map((f) => (
        <span key={f} className="flag" title={flagWhy(f)}>{flag(f)}</span>
      ))}
      {max && flags.length > max && <span className="muted">+{flags.length - max}</span>}
    </>
  );
}

export function WhyList({ flags }: { flags: string[] }) {
  const { flag, flagWhy, t } = useI18n();
  if (!flags.length) return <Badge kind="ok">{t("an.noFlags")}</Badge>;
  return (
    <ul className="why">
      {flags.map((f) => (
        <li key={f}>
          <div>
            <b>{flag(f)}</b>
            <span>{flagWhy(f)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function RiskView({ a }: { a: Analysis }) {
  const { t } = useI18n();
  const { risk: r, snapshot: s } = a;
  const color = r.verdict === "SAFE" ? "rgb(var(--ok))" : r.verdict === "CAUTION" ? "rgb(var(--warn))" : "rgb(var(--bad))";
  return (
    <>
      <div className="row between">
        <div>
          <span className="big" style={{ color }}>{r.score}</span>
          <span className="muted"> / 100 {t("an.risk")}</span>
        </div>
        <Verdict v={r.verdict} />
      </div>
      <div className="meter mt">
        <div style={{ width: `${Math.max(r.score, 2)}%`, background: color }} />
      </div>
      <div className="mt" style={{ minHeight: 26 }}>
        {r.flagNames.length ? <FlagChips flags={r.flagNames} /> : <Badge kind="ok">{t("an.noFlags")}</Badge>}
      </div>
      <table className="kv mt">
        <tbody>
          <tr><td>{t("an.price")}</td><td>{usd(s.priceUsd)}</td></tr>
          <tr><td>{t("an.liqVol")}</td><td>{usdCompact(s.liquidityUsd)} · {usdCompact(s.volume24hUsd)}</td></tr>
          <tr><td>{t("an.buysSells")}</td><td>{fmt(s.buys24h, 0)} / {fmt(s.sells24h, 0)}</td></tr>
          <tr><td>{t("an.holders")}</td><td>{fmt(s.holderCount, 0)} · {fmt(s.top10HolderPct, 1)}%</td></tr>
          <tr><td>{t("an.gt")}</td><td>{fmt(s.gtScore, 0)}</td></tr>
          <tr><td>{t("an.age")}</td><td>{s.poolAgeHours < 48 ? `${fmt(s.poolAgeHours, 1)} h` : `${fmt(s.poolAgeHours / 24, 0)} ${t("an.days")}`}</td></tr>
          {s.network === "solana" && <SolanaRows s={s} />}
        </tbody>
      </table>
    </>
  );
}

const yn = (v: string | undefined, L: (b: { en: string; vi: string }) => string) =>
  v === "yes" ? <b className="bad-t">{L({ en: "active", vi: "còn" })}</b> : v === "no" ? <span className="ok-t">{L({ en: "revoked", vi: "đã bỏ" })}</span> : <span className="muted">?</span>;

/** Mint-account facts for Solana tokens (from the chain, or CoinGecko when the RPC is unavailable). */
function SolanaRows({ s }: { s: Analysis["snapshot"] }) {
  const { L } = useI18n();
  const t22 = s.token2022;
  return (
    <>
      <tr><td>Mint authority</td><td>{yn(s.mintAuthority, L)}</td></tr>
      <tr><td>Freeze authority</td><td>{yn(s.freezeAuthority, L)}</td></tr>
      <tr>
        <td>{L({ en: "Token program", vi: "Chương trình token" })}</td>
        <td>
          {t22 ? "Token-2022" : s.authoritySource === "rpc" ? "SPL Token" : "?"}
          {t22 && t22.extensions.length > 0 && <div className="muted" style={{ fontSize: 12 }}>{t22.extensions.join(", ")}</div>}
        </td>
      </tr>
      {t22?.transferFeeBps != null && <tr><td>{L({ en: "Transfer fee", vi: "Phí chuyển" })}</td><td>{(t22.transferFeeBps / 100).toFixed(2)}%</td></tr>}
      <tr><td>{L({ en: "Checked via", vi: "Kiểm tra qua" })}</td><td className="muted">{s.authoritySource === "rpc" ? L({ en: "mint account onchain", vi: "tài khoản mint trên chain" }) : "CoinGecko"}</td></tr>
      <SecondOpinionRows s={s} />
    </>
  );
}

/** RugCheck + Jupiter shown next to LongToKit's own score, so a disagreement is visible. */
function SecondOpinionRows({ s }: { s: Analysis["snapshot"] }) {
  const { L } = useI18n();
  const rc = s.secondOpinion?.rugcheck;
  const jup = s.secondOpinion?.jupiter;
  if (!rc && !jup) return null;
  const bucket = rc ? rugcheckBucket(rc) : null;
  const cls = bucket === "danger" ? "bad-t" : bucket === "warn" ? "warn-t" : bucket === "good" ? "ok-t" : "muted";
  return (
    <>
      <tr><td colSpan={2} className="muted" style={{ paddingTop: 12, fontSize: 12, textTransform: "uppercase", letterSpacing: ".04em" }}>{L({ en: "Second opinion", vi: "Ý kiến thứ hai" })}</td></tr>
      {rc && (
        <tr>
          <td>
            <a href={`https://rugcheck.xyz/tokens/${s.address}`} target="_blank" rel="noreferrer">RugCheck</a>
          </td>
          <td>
            <b className={cls}>{rc.rugged ? "RUGGED" : rc.scoreNormalised !== null ? `${rc.scoreNormalised}/100` : "?"}</b>
            <span className="muted"> {L({ en: "(higher = riskier)", vi: "(cao = rủi ro hơn)" })}</span>
            {rc.lpLockedPct !== null && <div className="muted" style={{ fontSize: 12 }}>{L({ en: "LP locked", vi: "LP khoá" })}: {fmt(rc.lpLockedPct, 1)}%</div>}
            {rc.risks.length > 0 && (
              <div style={{ fontSize: 12 }}>
                {rc.risks.slice(0, 5).map((r) => (
                  <div key={r.name} className={r.level === "danger" ? "bad-t" : r.level === "warn" ? "warn-t" : "muted"}>• {r.name}{r.value ? ` (${r.value})` : ""}</div>
                ))}
              </div>
            )}
          </td>
        </tr>
      )}
      {jup && (
        <tr>
          <td>
            <a href={`https://jup.ag/tokens/${s.address}`} target="_blank" rel="noreferrer">Jupiter</a>
          </td>
          <td>
            {jup.isSus ? <b className="bad-t">{L({ en: "flagged suspicious", vi: "bị gắn cờ đáng ngờ" })}</b> : jup.isVerified ? <b className="ok-t">{L({ en: "verified", vi: "đã xác minh" })}</b> : <span className="muted">{L({ en: "not verified", vi: "chưa xác minh" })}</span>}
            {jup.organicScore !== null && <div className="muted" style={{ fontSize: 12 }}>Organic score: {fmt(jup.organicScore, 0)}/100{jup.organicScoreLabel ? ` (${jup.organicScoreLabel})` : ""}</div>}
          </td>
        </tr>
      )}
    </>
  );
}

export function SanityView({ a }: { a: Analysis }) {
  const { t } = useI18n();
  const s = a.sanity;
  if (s.applicable === false) return <p>{t("an.notEth")}</p>;
  return (
    <>
      <div className="row between">
        <div>
          <span className={`big ${s.ok ? "ok-t" : "bad-t"}`}>{fmt(s.deviationBps / 100, 2)}%</span>
          <span className="muted"> {t("an.gapLabel")}</span>
        </div>
        <Verdict v={s.ok ? "CONSISTENT" : "DIVERGENT"} />
      </div>
      <table className="kv mt">
        <tbody>
          <tr><td>{t("an.cgPrice")}</td><td>{usd(s.reportedUsd)}</td></tr>
          <tr><td>{t("an.poolPrice")}</td><td>{usd(s.impliedUsd)}</td></tr>
          <tr><td>Chainlink ETH/USD (Sepolia)</td><td>${fmt(s.chainlinkNativeUsd, 2)}</td></tr>
        </tbody>
      </table>
      <p className="muted mt">{t("an.gapNote")}</p>
    </>
  );
}
