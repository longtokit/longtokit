// Records the browser part of the LongToKit demo video (about 2:15) with on-screen captions.
// Needs the app running (npm run dev) with a real COINGECKO_API_KEY.
//   npm i -D playwright && npx playwright install chromium ffmpeg   (once)
//   node scripts/record-demo.mjs [http://localhost:3000]
// Output: demo-video/longtokit-demo-browser.webm  (YouTube accepts .webm; convert for iMovie, see docs)
import { chromium } from "playwright";
import { mkdirSync, readdirSync } from "node:fs";

const BASE = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const OUT = "demo-video";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const W = 1440, H = 810;
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function caption(page, text) {
  await page.evaluate((t) => {
    let el = document.getElementById("__demo_caption");
    if (!el) {
      el = document.createElement("div");
      el.id = "__demo_caption";
      Object.assign(el.style, {
        position: "fixed", left: "50%", bottom: "28px", transform: "translateX(-50%)", zIndex: 99999,
        maxWidth: "1100px", padding: "14px 22px", borderRadius: "12px", background: "rgba(12,22,44,.92)",
        color: "#fff", font: "600 22px/1.4 Inter, system-ui, sans-serif", textAlign: "center",
        boxShadow: "0 8px 30px rgba(0,0,0,.25)", transition: "opacity .3s",
      });
      document.body.appendChild(el);
    }
    el.style.opacity = t ? "1" : "0";
    el.textContent = t;
  }, text);
}

async function scrollTo(page, y, ms = 2500) {
  await page.evaluate(([y, ms]) => {
    const start = window.scrollY, d = y - start, t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      window.scrollTo(0, start + d * (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, [y, ms]);
  await sleep(ms + 200);
}

async function go(page, path, waitFor) {
  await page.goto(BASE + path, { waitUntil: "domcontentloaded" });
  if (waitFor) await page.waitForSelector(waitFor, { timeout: 45_000 }).catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
  await sleep(800);
}

// pick a real red-flag token before recording, so the video never waits on it
const health = await fetch(`${BASE}/api/ui/launch-health?network=solana`).then((r) => r.json());
if (health.error) throw new Error(`launch-health failed: ${health.error}. Is COINGECKO_API_KEY set?`);
const red = health.worst?.[0]?.baseAddress;
if (!red) throw new Error("No red-flag token right now. Run again in a few minutes.");
console.log("Headline:", health.headline);
console.log("Red token:", health.worst[0].baseSymbol, red);
// warm up the token pages (CoinGecko + RPC + RugCheck calls) so they load instantly on camera
const findVerdict = (o) => {
  if (!o || typeof o !== "object") return null;
  if (typeof o.verdict === "string") return o.verdict;
  for (const v of Object.values(o)) {
    const f = findVerdict(v);
    if (f) return f;
  }
  return null;
};
const [redRes, bonkRes] = await Promise.all([red, BONK].map((m) => fetch(`${BASE}/api/ui/analyze/solana/${m}`).then((r) => r.json()).catch(() => null)));
const redVerdict = findVerdict(redRes) ?? "CAUTION";
const bonkVerdict = findVerdict(bonkRes) ?? "SAFE";
console.log("Verdicts:", health.worst[0].baseSymbol, redVerdict, "| BONK", bonkVerdict);
if (bonkVerdict !== "SAFE") console.warn("! BONK is not SAFE right now; the caption will say so. Consider re-recording later.");

const headless = process.env.HEADLESS === "1";
const browser = await (process.env.PW_EXECUTABLE
  ? chromium.launch({ executablePath: process.env.PW_EXECUTABLE, headless })
  : process.env.PW_CHANNEL
    ? chromium.launch({ channel: process.env.PW_CHANNEL, headless })
    : chromium.launch({ headless })); // Playwright's own Chromium: its video recorder matches it
const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: OUT, size: { width: W, height: H } } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem("longtail.lang", "en");
    localStorage.setItem("longtail.network", "solana");
  } catch {}
});
const page = await ctx.newPage();

// 1 · Insights (0:00–0:30)
await go(page, "/insights", "table");
await caption(page, "AI agents now buy Solana tokens minutes after launch. What are they buying?");
await sleep(5000);
await caption(page, "Live study: every new Solana pool CoinGecko sees, grouped by launchpad.");
await sleep(5000);
await scrollTo(page, 330);
await caption(page, "Too thin to exit. Buys with zero sells. Already dumped.");
await sleep(6000);
await scrollTo(page, 760);
await caption(page, "These are the tokens an agent would buy if it just follows 'new' or 'trending'.");
await sleep(6000);

// 2 · Red token (0:30–0:58)
await go(page, `/t/solana/${red}`, "table");
await caption(page, `One of them. LongToKit checks it in about a second: ${redVerdict}.`);
await sleep(5000);
await scrollTo(page, 420);
await caption(page, "Each flag in plain words: CoinGecko onchain data + the token's mint account read from Solana.");
await sleep(7000);
await scrollTo(page, 900);
await caption(page, "Checks include freeze and mint authority, Token-2022 extensions, RugCheck and Jupiter as a second opinion.");
await sleep(7000);

// 3 · BONK (0:58–1:15)
await go(page, `/t/solana/${BONK}`, "table");
await caption(page, bonkVerdict === "SAFE" ? "Compare BONK: authorities renounced, deep liquidity → SAFE." : `Compare BONK, an established token: ${bonkVerdict}, with the reasons shown.`);
await sleep(6000);
await scrollTo(page, 500);
await caption(page, "Only SAFE tokens get a Jupiter quote, returned unsigned. LongToKit never holds keys.");
await sleep(7000);

// 4 · Radar (1:15–1:30)
await go(page, "/radar?network=solana", "table");
await caption(page, "Rug Radar: new and trending Solana tokens, riskiest first, refreshed every 2 minutes.");
await sleep(6000);
await scrollTo(page, 450);
await sleep(5000);

// 5 · For agents (1:30–1:50)
await go(page, "/agents/solana");
await caption(page, "For agents: an MCP tool, a free API, or x402 — 0.01 USDC per check, paid on Solana.");
await sleep(7000);
await scrollTo(page, 600);
await caption(page, "Solana Agent Kit plugin: longtokitAssertSafe() throws unless the token is SAFE.");
await sleep(7000);

// 6 · Stats (1:50–2:05)
await go(page, "/stats");
await caption(page, "Every verdict is re-checked after 24 hours and 7 days, in public.");
await sleep(6000);
await scrollTo(page, 700);
await sleep(5000);

// 7 · End card (2:05–2:15)
await page.setContent(`<html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0c162c;color:#fff;font-family:Inter,system-ui,sans-serif">
  <div style="text-align:center"><div style="font-size:56px;font-weight:700">LongToKit</div>
  <div style="font-size:26px;margin-top:14px;opacity:.85">Pre-trade safety for AI agents on Solana</div>
  <div style="font-size:20px;margin-top:34px;opacity:.7">MCP · x402 on Solana · Solana Agent Kit · open source (MIT)</div>
  <div style="font-size:18px;margin-top:40px;opacity:.6">Data provided by CoinGecko</div></div></body></html>`);
await sleep(9000);

const video = page.video();
await ctx.close();
await browser.close();
const dst = `${OUT}/longtokit-demo-browser.webm`;
await video.saveAs(dst);
await video.delete().catch(() => {});
console.log("Saved", dst, "| other files in", OUT, ":", readdirSync(OUT).join(", "));
