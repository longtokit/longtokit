import { normAddr } from "@/core/networks";
import { ImageResponse } from "next/og";
import { analyze } from "@/lib/server/data";
import { decisionOf } from "@/lib/verdict";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "LongToKit token check";

const FLAG: Record<string, string> = {
  HONEYPOT: "Honeypot: holders cannot sell",
  NO_SELLS: "Many buys, zero sells in 24h",
  LOW_LIQUIDITY: "Liquidity under $50k",
  WHALE_CONCENTRATION: "Top 10 wallets hold over 50%",
  MINT_AUTHORITY: "Owner can mint more tokens",
  LOW_GT_SCORE: "Low GeckoTerminal trust score",
  PRICE_CRASH: "Price down over 50% in 24h",
  NEW_POOL: "Pool younger than 3 days",
  FEW_HOLDERS: "Fewer than 200 holders",
  WASH_TRADING: "Volume over 10x liquidity",
  HONEYPOT_UNKNOWN: "Honeypot status unknown",
};

export default async function Image({ params }: { params: Promise<{ network: string; address: string }> }) {
  const { network, address } = await params;
  let symbol = address.slice(0, 8);
  let buy = false;
  let score = 0;
  let flags: string[] = [];
  let gap = 0;
  try {
    const a = await analyze(network, normAddr(network, address));
    symbol = a.snapshot.symbol;
    buy = decisionOf(a).buy;
    score = a.risk.score;
    flags = a.risk.flagNames.slice(0, 3);
    gap = a.sanity.deviationBps / 100;
  } catch {
    /* render a neutral card */
  }
  const accent = buy ? "#129D71" : "#D92D3A";
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#0B101C", color: "white", padding: 64, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 30, fontWeight: 700, letterSpacing: "-0.01em" }}>
          <svg width="44" height="44" viewBox="0 0 26 26">
            <rect width="26" height="26" rx="7" fill="#375BD2" />
            <path d="M6.5 8.5C14 8.5 12 17.5 19.5 17.5" stroke="white" strokeWidth="2.4" fill="none" strokeLinecap="round" />
            <circle cx="6.5" cy="8.5" r="1.9" fill="white" />
            <circle cx="19.5" cy="17.5" r="1.9" fill="white" />
          </svg>
          <div style={{ display: "flex" }}>
            <span>LongTo</span>
            <span style={{ color: "#6A8CFF" }}>Kit</span>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 56 }}>
          <div style={{ fontSize: 34, color: "rgba(255,255,255,0.6)" }}>{`$${symbol} · ${network}`}</div>
          <div style={{ fontSize: 92, fontWeight: 700, color: accent, marginTop: 8 }}>{buy ? "Safe to trade" : "Do not trade"}</div>
          <div style={{ fontSize: 34, marginTop: 12, display: "flex", gap: 28 }}>
            <span>{`Risk ${score}/100`}</span>
            <span style={{ color: "rgba(255,255,255,0.6)" }}>{`Price gap vs Chainlink ${gap.toFixed(1)}%`}</span>
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 36 }}>
          {flags.map((f) => (
            <div key={f} style={{ display: "flex", fontSize: 26, padding: "8px 18px", borderRadius: 10, background: "rgba(217,45,58,0.18)", color: "#FF9AA2" }}>{FLAG[f] ?? f}</div>
          ))}
        </div>
        <div style={{ marginTop: "auto", display: "flex", justifyContent: "space-between", fontSize: 24, color: "rgba(255,255,255,0.5)" }}>
          <span>Data provided by CoinGecko · verified with Chainlink</span>
          <span>Not investment advice</span>
        </div>
      </div>
    ),
    size,
  );
}
