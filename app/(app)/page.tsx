"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useReadContract } from "wagmi";
import { sepolia } from "wagmi/chains";
import { ArrowRight, Braces, Clock, Crosshair, Database, Dices, FileSignature, Gauge, Plug, Radar, Scale, ShieldCheck, Sigma, Wallet } from "lucide-react";
import { getJson, TokenPicker, type TokenRef } from "@/components/token-picker";
import { DecisionCard, RiskView, SanityView, WhyList, type Analysis } from "@/components/analysis";
import { useDeployment } from "@/components/deployment";
import { useEthUsd, useTracked } from "@/components/hooks";
import { useI18n, type TKey } from "@/components/i18n";
import { fmt, NetworkSwitch, useUiNetwork } from "@/components/ui";
import { AIRDROP_ABI } from "@/lib/chain";

const MODULES: { n: string; href: string; icon: typeof Database; title: TKey; text: TKey }[] = [
  { n: "01", href: "/radar", icon: Radar, title: "nav.radar", text: "mod.radar" },
  { n: "02", href: "/oracle", icon: Database, title: "nav.oracle", text: "mod.oracle" },
  { n: "03", href: "/guard", icon: ShieldCheck, title: "nav.guard", text: "mod.guard" },
  { n: "04", href: "/sanity", icon: Scale, title: "nav.sanity", text: "mod.sanity" },
  { n: "05", href: "/airdrop", icon: Dices, title: "nav.airdrop", text: "mod.airdrop" },
  { n: "06", href: "/marketplace", icon: Wallet, title: "nav.api", text: "mod.api" },
];

const FLOW = [
  { icon: Clock, tag: "01 · CRON", title: { en: "Schedule", vi: "Lịch chạy" }, text: { en: "Every 10 min on each DON node", vi: "Mỗi 10 phút trên mỗi node DON" } },
  { icon: Plug, tag: "02 · HTTP", title: { en: "Token + pools", vi: "Token + pool" }, text: { en: "CoinGecko price, liquidity, trades", vi: "Giá, thanh khoản, giao dịch từ CoinGecko" } },
  { icon: Braces, tag: "03 · HTTP", title: { en: "Token info", vi: "Thông tin token" }, text: { en: "GT score, holders, honeypot", vi: "Điểm GT, holder, honeypot" } },
  { icon: Sigma, tag: "04 · DON", title: { en: "Median consensus", vi: "Đồng thuận trung vị" }, text: { en: "One bad node can't move a field", vi: "Một node sai không làm lệch được dữ liệu" } },
  { icon: Gauge, tag: "05 · DON", title: { en: "Risk model", vi: "Mô hình rủi ro" }, text: { en: "Deterministic score 0–100 + flags", vi: "Điểm 0–100 cố định + cờ cảnh báo" } },
  { icon: FileSignature, tag: "06 · EVM", title: { en: "onReport", vi: "onReport" }, text: { en: "Forwarder → LongToOracle", vi: "Forwarder → LongToOracle" } },
];

export default function Home() {
  const { t, L } = useI18n();
  const { deployment } = useDeployment();
  const { rows } = useTracked();
  const eth = useEthUsd();
  const rounds = useReadContract({ chainId: sepolia.id, address: deployment?.FairAirdrop, abi: AIRDROP_ABI, functionName: "roundCount", query: { enabled: !!deployment } });
  const blocked = rows.filter((r) => r.guard && !r.guard.ok).length;

  return (
    <>
      <section className="night">
        <div className="container hero">
          <div className="eyebrow">{t("home.eyebrow")}</div>
          <h1>{t("home.title")}</h1>
          <p className="lead">{t("home.lead")}</p>
          <div className="row">
            <a href="#check" className="btn lg">{t("home.cta.check")} <ArrowRight size={16} /></a>
            <Link href="/radar" className="btn lg white">{t("home.cta.radar")}</Link>
          </div>
          <div className="stats">
            <div className="stat"><div className="k">{t("home.stat.tokens")}</div><div className="v">{deployment ? rows.length : "–"}</div><div className="s">LongToOracle · Sepolia</div></div>
            <div className="stat"><div className="k">{t("home.stat.blocked")}</div><div className="v">{deployment ? blocked : "–"}</div><div className="s">{t("home.stat.blocked.s")}</div></div>
            <div className="stat"><div className="k">{t("home.stat.rounds")}</div><div className="v">{rounds.data !== undefined ? rounds.data.toString() : "–"}</div><div className="s">{t("home.stat.rounds.s")}</div></div>
            <div className="stat"><div className="k">Chainlink ETH/USD</div><div className="v">{eth ? `$${fmt(eth.value, 0)}` : "–"}</div><div className="s">{t("home.stat.eth.s")}</div></div>
          </div>
        </div>
      </section>

      <section className="container" style={{ paddingTop: 40 }}>
        <Link href="/challenges/rug-hunter" className="rh-hero">
          <div className="rh-hero-l">
            <span className="rh-live"><span className="rh-pulse" /> {L({ en: "New challenge · Live now", vi: "Challenge mới · Đang diễn ra" })}</span>
            <h2><Crosshair size={26} /> Rug Hunter Weekly</h2>
            <p>{L({ en: "Think you can spot a rug before LongToKit does? Call RUG or LIVE on fresh tokens, climb the weekly leaderboard.", vi: "Bạn nghĩ mình nhận ra rug sớm hơn LongToKit? Đoán RUG hay SỐNG cho token mới, leo bảng xếp hạng tuần." })}</p>
          </div>
          <span className="btn lg white">{L({ en: "Play now", vi: "Chơi ngay" })} <ArrowRight size={16} /></span>
        </Link>
      </section>

      <Analyzer />

      <section className="section container" style={{ paddingTop: 0 }}>
        <div className="eyebrow">{t("home.how")}</div>
        <h2 className="h2">{t("home.how.title")}</h2>
        <div className="grid mt-l" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
          {MODULES.map((m) => (
            <Link key={m.n} href={m.href} className="card">
              <div className="card-head">
                <div className="icon"><m.icon size={18} /></div>
                <span className="num">{m.n}</span>
              </div>
              <h3>{t(m.title)}</h3>
              <p>{t(m.text)}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="night section">
        <div className="container">
          <div className="eyebrow">{t("home.flow.eyebrow")}</div>
          <h2 className="h2">{t("home.flow.title")}</h2>
          <p className="sub">{t("home.flow.sub")}</p>
          <div className="grid g6 mt-l">
            {FLOW.map((f) => (
              <div key={f.tag} className="ncard">
                <div className="row between">
                  <div className="icon"><f.icon size={17} /></div>
                  <span className="chip">{f.tag}</span>
                </div>
                <h4>{L(f.title)}</h4>
                <p>{L(f.text)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

function Analyzer() {
  const { t } = useI18n();
  const [token, setToken] = useState<TokenRef | null>(null);
  const [network, setNetwork] = useUiNetwork();
  const [a, setA] = useState<Analysis | null>(null);
  useEffect(() => setToken(null), [network]);
  const [err, setErr] = useState("");
  const onChange = useCallback((tk: TokenRef) => setToken(tk), []);
  useEffect(() => {
    if (!token) return;
    setA(null);
    setErr("");
    getJson<Analysis>(`/api/ui/analyze/${token.network}/${token.address}`).then(setA).catch((e) => setErr(e.message));
  }, [token]);

  return (
    <section id="check" className="container section" style={{ scrollMarginTop: 80 }}>
      <div className="eyebrow">{t("home.try")}</div>
      <h2 className="h2">{t("home.try.title")}</h2>
      <p className="sub">{t("home.try.sub")}</p>
      <div className="card mt-l">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <NetworkSwitch value={network} onChange={setNetwork} />
          {network === "solana" && <span className="muted" style={{ fontSize: 13 }}>{t("home.solNote")}</span>}
        </div>
        <TokenPicker value={token} onChange={onChange} network={network} />
      </div>
      {err && <div className="alert bad mt">{err}</div>}
      {!a && !err && <div className="muted mt">{t("an.analyzing")}</div>}
      {a && (
        <div className="stack mt">
          <DecisionCard a={a} />
          <div className="grid g3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
            <div className="card"><div className="eyebrow" style={{ marginBottom: 12 }}>{t("an.riskTitle")}</div><RiskView a={a} /></div>
            <div className="card"><div className="eyebrow" style={{ marginBottom: 12 }}>{t("an.whyTitle")}</div><WhyList flags={a.risk.flagNames} /></div>
            <div className="card"><div className="eyebrow" style={{ marginBottom: 12 }}>{t("an.priceTitle")}</div><SanityView a={a} /></div>
          </div>
        </div>
      )}
    </section>
  );
}
