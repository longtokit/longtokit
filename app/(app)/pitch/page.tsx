// Printable one-pager (English) for meetings. Numbers are live; the QR code points at this deployment.
import { headers } from "next/headers";
import QRCode from "qrcode";
import type { Metadata } from "next";
import { readStats } from "@/lib/server/stats";
import { readSummary } from "@/lib/server/outcomes";
import { paymentOptions } from "@/lib/server/x402";
import { PrintButton } from "./print-button";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "LongToKit · one-pager" };

export default async function Pitch() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? `${host.startsWith("localhost") ? "http" : "https"}://${host}`).replace(/\/$/, "");
  const [qr, stats, acc] = await Promise.all([
    QRCode.toString(site, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#1b2333", light: "#ffffff" } }),
    readStats(30).catch(() => null) as Promise<{ tiers: Record<"testnet" | "mainnet", { total: Record<string, number>; organic?: { total: Record<string, number> }; contest?: { total: Record<string, number> } }>; currentTier: "testnet" | "mainnet" } | null>,
    readSummary().catch(() => null),
  ]);
  // show mainnet numbers once there are any, otherwise the tier the server runs on (labelled)
  const tierName = stats && (stats.tiers.mainnet.total.checks ?? 0) > 0 ? "mainnet" : (stats?.currentTier ?? "testnet");
  // organic = without usage that came from challenges (Agent Arena, Rug Hunter); see /stats
  const t = stats?.tiers[tierName].organic?.total ?? stats?.tiers[tierName].total ?? {};
  const fromContests = (stats?.tiers[tierName].contest?.total.checks ?? 0) + (stats?.tiers[tierName].contest?.total.paid ?? 0);
  const block = acc?.rows.find((r) => r.verdict === "BLOCK");
  const sol = paymentOptions().find((o) => o.family === "solana");
  const nums = [
    { v: (t.checks ?? 0).toLocaleString("en-US"), l: "token checks" },
    { v: (t.ublock ?? 0).toLocaleString("en-US"), l: "unique tokens blocked" },
    { v: (t.paid ?? 0).toLocaleString("en-US"), l: `paid x402 calls (${tierName})` },
    { v: block && block.n7 ? `${Math.round((block.rug7 / block.n7) * 100)}%` : block && block.n1 ? `${Math.round((block.rug1 / block.n1) * 100)}%` : "tracking", l: block?.n7 ? "of BLOCKs rugged in 7d" : block?.n1 ? "of BLOCKs rugged in 24h" : "accuracy (live at /stats)" },
  ];

  return (
    <div style={{ padding: "8px 0 30px" }}>
      <div className="pitch-actions">
        <PrintButton />
      </div>
      <article className="pitch">
        <div className="pitch-grid">
          <div>
            <div className="eyebrow">LongToKit · pre-trade safety for Solana agents</div>
            <h1>Agents can pay now. Nobody tells them which token is a trap.</h1>
            <p className="lead">
              Before an AI agent buys a long-tail token, it asks LongToKit: one MCP tool or one x402 call for 0.01 USDC. Rugs and honeypots get <b>BLOCK</b>; only <b>SAFE</b> tokens get a
              Jupiter quote, returned unsigned for the agent&apos;s own wallet.
            </p>
          </div>
          <div className="pitch-qr">
            <div dangerouslySetInnerHTML={{ __html: qr }} />
            {site.replace(/^https?:\/\//, "")}
          </div>
        </div>

        <h3>Live numbers · {tierName === "mainnet" ? "mainnet" : "devnet / testnet"}{fromContests > 0 ? " · organic (contest usage excluded, see /stats)" : ""}</h3>
        <div className="pitch-nums">
          {nums.map((x) => (
            <div key={x.l}>
              <b>{x.v}</b>
              <span>{x.l}</span>
            </div>
          ))}
        </div>

        <h3>How it works</h3>
        <ol>
          <li><b>Score:</b> CoinGecko onchain data (liquidity, holders, trades, pool age) + Solana mint account (mint/freeze authority, Token-2022 permanent delegate, transfer fee/hook) + RugCheck and Jupiter as second opinion.</li>
          <li><b>Pay per call:</b> x402 in USDC on Solana{sol ? ` (${sol.label})` : ""}; the facilitator pays the fee, the agent needs no SOL and no API key.</li>
          <li><b>Brake:</b> <code>safe_swap_quote</code> refuses CAUTION/BLOCK tokens; SAFE tokens get an unsigned Jupiter transaction. LongToKit never holds keys or trades.</li>
        </ol>

        <h3>Plug in</h3>
        <ul>
          <li><b>MCP</b> (Claude, Cursor, any agent): <code>check_token</code>, <code>check_tokens</code>, <code>rug_radar</code>, <code>safe_swap_quote</code>, <code>payment_info</code></li>
          <li><b>Agent skill</b>: <code>{site.replace(/^https?:\/\//, "")}/skill.md</code> · agent card <code>/.well-known/agent.json</code></li>
          <li><b>Solana Agent Kit</b> plugin: <code>LONGTOKIT_CHECK_TOKEN_RISK</code>, <code>longtokitAssertSafe()</code></li>
          <li><b>Humans</b>: Rug Radar, token pages, watchlist with Telegram alerts (Phantom sign-in)</li>
        </ul>

        <h3>Next 10 weeks</h3>
        <ul>
          <li><b>M1</b>: x402 on Solana mainnet, open source (MIT), npm packages, public stats</li>
          <li><b>M2</b>: public accuracy report on 1,000+ new Solana tokens</li>
          <li><b>M3</b>: verdicts signed inside Solana Confidential Compute and checked by an Anchor program (devnet PoC)</li>
        </ul>

        <p className="muted" style={{ fontSize: 12, marginTop: 22 }}>
          Data: CoinGecko onchain API, RugCheck, Jupiter, Solana RPC. Automated analysis, not financial advice. Also runs on EVM with Chainlink CRE + RugGuard.
        </p>
      </article>
    </div>
  );
}
