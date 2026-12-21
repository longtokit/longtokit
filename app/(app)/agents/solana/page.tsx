"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell, BookOpen, Bot, Coins, Cpu, ExternalLink, Fingerprint, Plug, Radar, Repeat, ShieldCheck, Sparkles } from "lucide-react";
import { Page, PageHead } from "@/components/ui";
import { useI18n } from "@/components/i18n";
import { useSolanaSession, shortSol } from "@/components/solana-auth";

type Catalog = { paymentOptions: { network: string; label: string; payTo: string; family: "evm" | "solana" }[]; services: { id: string; price: string; endpoint: string }[] };
type Bi = { en: string; vi: string };

const TOOLS: { icon: typeof Bot; title: Bi; body: Bi; code?: string; href?: string }[] = [
  {
    icon: Plug,
    title: { en: "MCP server", vi: "MCP server" },
    body: { en: "check_token, check_tokens, rug_radar, safe_swap_quote, payment_info. Works in Claude, Cursor and any MCP client.", vi: "check_token, check_tokens, rug_radar, safe_swap_quote, payment_info. Dùng được trong Claude, Cursor và mọi MCP client." },
    code: "node mcp/dist/longtokit-mcp.mjs",
  },
  {
    icon: BookOpen,
    title: { en: "Agent skill", vi: "Agent skill" },
    body: { en: "One SKILL.md that teaches any agent how to call LongToKit, pay with x402 and read the verdict.", vi: "Một file SKILL.md hướng dẫn agent gọi LongToKit, trả phí x402 và đọc kết luận." },
    code: "/skill.md · /.well-known/agent.json",
    href: "/skill.md",
  },
  {
    icon: Bot,
    title: { en: "Solana Agent Kit plugin", vi: "Plugin Solana Agent Kit" },
    body: { en: "Actions LONGTOKIT_CHECK_TOKEN_RISK, LONGTOKIT_RUG_RADAR; methods longtokitAssertSafe and longtokitSafeSwapQuote.", vi: "Action LONGTOKIT_CHECK_TOKEN_RISK, LONGTOKIT_RUG_RADAR; method longtokitAssertSafe và longtokitSafeSwapQuote." },
    code: "agent.use(createLongToKitPlugin())",
  },
  {
    icon: Coins,
    title: { en: "x402 in USDC on Solana", vi: "Trả phí x402 bằng USDC trên Solana" },
    body: { en: "Pay per call with USDC; the facilitator pays the network fee, so the agent needs no SOL.", vi: "Trả theo lượt bằng USDC; facilitator trả phí mạng nên agent không cần SOL." },
    code: "npm run agent:sol -- <mint>",
  },
  {
    icon: Repeat,
    title: { en: "Safe swap quote (Jupiter)", vi: "Báo giá an toàn (Jupiter)" },
    body: { en: "A Jupiter quote only for SAFE tokens, plus an unsigned transaction for the user's own wallet. LongToKit never signs.", vi: "Báo giá Jupiter chỉ cho token SAFE, kèm giao dịch chưa ký cho ví của người dùng. LongToKit không bao giờ ký." },
    code: "GET /api/solana/quote?outputMint=…&amount=…",
  },
  {
    icon: ShieldCheck,
    title: { en: "Second opinion", vi: "Ý kiến thứ hai" },
    body: { en: "Mint account checks plus RugCheck and Jupiter signals, shown side by side with LongToKit's own score.", vi: "Kiểm tra tài khoản mint, cộng tín hiệu RugCheck và Jupiter, hiện cạnh điểm của LongToKit." },
    code: "snapshot.secondOpinion",
  },
];

type Step = { status: "done" | "part" | "plan"; name: Bi; what: Bi; stage: string; href?: string };
const ROADMAP: Step[] = [
  { status: "done", name: { en: "Watchlist alerts", vi: "Cảnh báo Watchlist" }, what: { en: "Phantom sign-in, server watchlist, Telegram message when a verdict changes", vi: "Đăng nhập Phantom, Watchlist lưu trên máy chủ, tin Telegram khi kết luận đổi" }, stage: "S4b" },
  { status: "plan", name: { en: "Agent Registry (ERC-8004)", vi: "Agent Registry (ERC-8004)" }, what: { en: "Onchain identity for LongToKit with its MCP endpoint and agent card; portable reputation, same standard as the EVM side", vi: "Danh tính onchain cho LongToKit kèm endpoint MCP và agent card; uy tín di động, cùng chuẩn với phía EVM" }, stage: "S5a", href: "https://solana.com/agent-registry" },
  { status: "plan", name: { en: "pay.sh + awesome-solana-ai", vi: "pay.sh + awesome-solana-ai" }, what: { en: "List the paid API where agents look for tools", vi: "Đăng API trả phí ở nơi agent tìm công cụ" }, stage: "S5a" },
  { status: "plan", name: { en: "Payment Channels", vi: "Payment Channels" }, what: { en: "Authorize a spending cap once, settle once: for agents that check hundreds of tokens", vi: "Ký hạn mức một lần, thanh toán một lần: cho agent kiểm tra hàng trăm token" }, stage: "S5b", href: "https://solana.com/payment-channels" },
  { status: "plan", name: { en: "Confidential Compute: signed verdicts", vi: "Confidential Compute: verdict có chữ ký" }, what: { en: "Score inside an attested TEE and sign the verdict, so Solana programs can check it before a swap (the Solana twin of CRE + RugGuard)", vi: "Chấm điểm trong TEE đã được xác thực và ký verdict, để chương trình Solana kiểm tra trước khi swap (bản Solana của CRE + RugGuard)" }, stage: "S6 · devnet", href: "https://www.solana.ai/confidential-compute" },
];

export default function SolanaAgentsPage() {
  const { L } = useI18n();
  const s = useSolanaSession();
  const [cat, setCat] = useState<Catalog | null>(null);
  useEffect(() => {
    fetch("/api/catalog").then((r) => r.json()).then(setCat).catch(() => setCat(null));
  }, []);
  const sol = cat?.paymentOptions.find((o) => o.family === "solana");
  const risk = cat?.services.find((x) => x.id === "longtail.risk");

  return (
    <Page>
      <PageHead
        eyebrow="Agents · Solana"
        title="Solana AI"
        sub={L({
          en: "Tools for Solana agents: check a token before trading, pay per call in USDC with x402, get a quote only for safe tokens. LongToKit never holds keys or trades for anyone.",
          vi: "Công cụ cho agent trên Solana: kiểm tra token trước khi giao dịch, trả phí theo lượt bằng USDC qua x402, chỉ nhận báo giá cho token an toàn. LongToKit không giữ khoá và không giao dịch thay ai.",
        })}
        docs="https://www.solana.ai/"
        action={
          <Link className="btn" href="/radar">
            <Radar size={15} /> Rug Radar
          </Link>
        }
      />

      <div className="sol-stats mt">
        <div className="card sol-stat">
          <div className="muted" style={{ fontSize: 12.5 }}>{L({ en: "x402 on Solana", vi: "x402 trên Solana" })}</div>
          <div style={{ fontWeight: 600, marginTop: 4 }}>{sol ? sol.label : L({ en: "off (set X402_SOLANA_PAY_TO)", vi: "tắt (đặt X402_SOLANA_PAY_TO)" })}</div>
          {sol && <div className="muted mono" style={{ fontSize: 12 }}>payTo {shortSol(sol.payTo)}</div>}
        </div>
        <div className="card sol-stat">
          <div className="muted" style={{ fontSize: 12.5 }}>{L({ en: "Risk check price", vi: "Giá một lần kiểm tra" })}</div>
          <div style={{ fontWeight: 600, marginTop: 4 }}>{risk?.price ?? "…"} USDC</div>
          <div className="muted" style={{ fontSize: 12 }}>{L({ en: "free trial: /api/ui/analyze (rate-limited)", vi: "dùng thử: /api/ui/analyze (giới hạn lượt)" })}</div>
        </div>
        <div className="card sol-stat">
          <div className="muted" style={{ fontSize: 12.5 }}>Phantom</div>
          <div style={{ fontWeight: 600, marginTop: 4 }}>{s.address ? shortSol(s.address) : L({ en: "not signed in", vi: "chưa đăng nhập" })}</div>
          <Link href="/watchlist" className="muted" style={{ fontSize: 12 }}>
            <Bell size={11} /> {L({ en: "alerts in Watchlist →", vi: "cảnh báo ở Watchlist →" })}
          </Link>
        </div>
      </div>

      <h2 className="sol-h2">{L({ en: "Agent toolkit", vi: "Bộ công cụ cho agent" })}</h2>
      <div className="sol-grid">
        {TOOLS.map((t) => {
          const Icon = t.icon;
          return (
            <div key={t.title.en} className="card sol-tool">
              <h4><Icon size={16} /> {L(t.title)}</h4>
              <p>{L(t.body)}</p>
              {t.code && (
                <div style={{ marginTop: 10 }}>
                  {t.href ? <a href={t.href} target="_blank" rel="noreferrer"><code>{t.code}</code></a> : <code>{t.code}</code>}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <h2 className="sol-h2">{L({ en: "Solana AI roadmap", vi: "Lộ trình Solana AI" })}</h2>
      <div className="card tablecard">
        <div style={{ overflowX: "auto" }}>
          <table className="table rh-table sol-roadmap">
            <thead>
              <tr>
                <th>{L({ en: "Feature", vi: "Tính năng" })}</th>
                <th>{L({ en: "What it adds", vi: "Thêm được gì" })}</th>
                <th>{L({ en: "Stage", vi: "Giai đoạn" })}</th>
              </tr>
            </thead>
            <tbody>
              {ROADMAP.map((r) => (
                <tr key={r.name.en}>
                  <td className="rh-main">
                    <span className={`status-dot ${r.status}`} />
                    {r.href ? <a href={r.href} target="_blank" rel="noreferrer">{L(r.name)} <ExternalLink size={11} /></a> : L(r.name)}
                  </td>
                  <td className="muted rh-wide" style={{ fontSize: 13.5 }}>{L(r.what)}</td>
                  <td className="mono rh-wide" data-label={L({ en: "Stage", vi: "Giai đoạn" })} style={{ fontSize: 12.5 }}>{r.stage}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card mt brakes">
        <h3 style={{ marginTop: 0, display: "flex", gap: 8, alignItems: "center" }}><Cpu size={17} /> Confidential Compute</h3>
        <p className="muted" style={{ fontSize: 14, margin: "0 0 10px" }}>
          {L({
            en: "Solana's toolkit for running code in attested hardware: the signing key is born inside the enclave, and an onchain verifier records the attestation so any program can check it cheaply. Still an unaudited devnet beta, so LongToKit will only prototype on devnet.",
            vi: "Bộ công cụ của Solana để chạy code trong phần cứng đã được xác thực: khoá ký sinh ra bên trong enclave, verifier onchain ghi lại attestation để chương trình nào cũng kiểm tra được với chi phí thấp. Hiện vẫn là bản beta devnet chưa audit, nên LongToKit chỉ làm thử trên devnet.",
          })}
        </p>
        <ol className="brake-list">
          <li><b><Sparkles size={13} /> {L({ en: "Score", vi: "Chấm điểm" })}</b><span>{L({ en: "LongToKit runs inside the TEE and scores the token.", vi: "LongToKit chạy trong TEE và chấm điểm token." })}</span></li>
          <li><b><Fingerprint size={13} /> {L({ en: "Sign", vi: "Ký" })}</b><span>{L({ en: "The enclave key signs {mint, verdict, score, slot}.", vi: "Khoá trong enclave ký {mint, verdict, score, slot}." })}</span></li>
          <li><b><ShieldCheck size={13} /> {L({ en: "Verify", vi: "Kiểm tra" })}</b><span>{L({ en: "A Solana program checks the signature and the attestation record, then allows or refuses the swap.", vi: "Chương trình Solana kiểm tra chữ ký và bản ghi attestation, rồi cho phép hoặc từ chối swap." })}</span></li>
        </ol>
        <div className="row" style={{ marginTop: 12, gap: 8 }}>
          <a className="btn outline sm" href="https://www.solana.ai/confidential-compute" target="_blank" rel="noreferrer">solana.ai/confidential-compute <ExternalLink size={13} /></a>
          <Link className="btn outline sm" href="/agents">{L({ en: "EVM side: Chainlink for Agents", vi: "Phía EVM: Chainlink for Agents" })}</Link>
        </div>
      </div>
    </Page>
  );
}
