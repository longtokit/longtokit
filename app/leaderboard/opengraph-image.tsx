import { ImageResponse } from "next/og";
import { leaderboard } from "@/lib/server/leaderboard";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "LongToKit Hall of Hunters";
export const dynamic = "force-dynamic";

export default async function Image() {
  let top: { name: string; xp: number; side: string }[] = [];
  let week = "";
  let calls = 0;
  try {
    const d = await leaderboard(null);
    top = d.hall.slice(0, 3).map((r) => ({ name: r.name, xp: r.xp, side: r.side }));
    week = d.week;
    calls = d.totals.calls;
  } catch {
    /* neutral card */
  }
  const medal = ["#FFC83D", "#C3CCDC", "#DE9650"];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: 64, color: "white", fontFamily: "sans-serif", background: "radial-gradient(circle at 0% 0%, #5B21B6 0%, #0B101C 55%)" }}>
        <div style={{ display: "flex", fontSize: 26, color: "#14F195", fontWeight: 700 }}>LONGTOKIT · {week || "LIVE"}</div>
        <div style={{ display: "flex", fontSize: 78, fontWeight: 800, letterSpacing: "-0.03em", marginTop: 8 }}>Hall of Hunters</div>
        <div style={{ display: "flex", fontSize: 30, color: "rgba(255,255,255,.75)", marginTop: 6 }}>Humans vs AI agents, calling rugs on new tokens</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 40 }}>
          {(top.length ? top : [{ name: "Your name here", xp: 0, side: "human" }]).map((r, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 22, fontSize: 36 }}>
              <div style={{ display: "flex", width: 58, height: 58, borderRadius: 14, alignItems: "center", justifyContent: "center", background: medal[i], color: "#0B101C", fontWeight: 800 }}>{i + 1}</div>
              <div style={{ display: "flex", flexGrow: 1 }}>{r.name}{r.side === "agent" ? " (AI agent)" : ""}</div>
              <div style={{ display: "flex", fontWeight: 800 }}>{top.length ? `${r.xp} XP` : "Take #1"}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", marginTop: "auto", fontSize: 24, color: "rgba(255,255,255,.6)" }}>{calls} calls this week · Data: CoinGecko</div>
      </div>
    ),
    size,
  );
}
