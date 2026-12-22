// Landing page: longtokit.xyz (served at /landing on any other host). No sidebar; every "open" link goes to the app host.
import type { Metadata } from "next";
import { appHref, docsHref, urls } from "@/lib/hosts";
import { latestBatch } from "@/lib/server/batch";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "LongToKit · ask before you buy",
  description: "Pre-trade safety for AI agents on Solana: SAFE, CAUTION or BLOCK in about a second, with the reasons, built on CoinGecko onchain data. MCP server, SDK and x402 pay-per-call.",
  openGraph: { title: "LongToKit · ask before you buy", description: "Pre-trade safety for AI agents on Solana.", images: ["/landing/verdict.webp"] },
};

const LOGO = (
  <svg viewBox="0 0 26 26" width="30" height="30" aria-hidden="true">
    <rect width="26" height="26" rx="7" fill="#375BD2" />
    <path d="M6.5 8.5C14 8.5 12 17.5 19.5 17.5" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    <circle cx="6.5" cy="8.5" r="1.9" fill="#fff" />
    <circle cx="19.5" cy="17.5" r="1.9" fill="#fff" />
  </svg>
);

async function batchNumbers() {
  try {
    const [sol, base] = await Promise.all([latestBatch("solana"), latestBatch("base")]);
    const count = (b: Awaited<ReturnType<typeof latestBatch>>) => {
      const v: Record<string, number> = {};
      for (const r of b?.rows ?? []) v[r.verdict] = (v[r.verdict] ?? 0) + 1;
      return { n: b?.rows.length ?? 0, block: v.BLOCK ?? 0, caution: v.CAUTION ?? 0, safe: v.SAFE ?? 0, at: b?.finishedAt ?? b?.startedAt ?? 0 };
    };
    const s = count(sol), b = count(base);
    if (!s.n && !b.n) return null;
    return { s, b };
  } catch {
    return null;
  }
}

export default async function Landing() {
  const u = urls();
  const api = u.api || "";
  const docs = docsHref("");
  const nums = await batchNumbers();
  const scanned = nums ? nums.s.n + nums.b.n : 0;
  const blocked = nums ? nums.s.block + nums.b.block : 0;
  return (
    <div className="ld">
      <header className="ld-nav">
        <a className="ld-brand" href="/">{LOGO}<span>LongTo<b>Kit</b></span></a>
        <nav>
          <a href="#how">How it works</a>
          <a href="#agents">For agents</a>
          <a href="#play">Challenges</a>
          <a href={docs}>Docs</a>
          <a href="https://github.com/longtokit/longtokit">GitHub</a>
        </nav>
        <a className="ld-btn ld-btn-sm" href={appHref("/")}>Open app</a>
      </header>

      <section className="ld-hero">
        <div className="ld-hero-copy">
          <span className="ld-kicker">Pre-trade safety for AI agents on Solana</span>
          <h1>Ask before<br />you buy.</h1>
          <p>
            Thousands of tokens launch on Solana every day, and AI agents now buy them on their own. LongToKit checks a token in about a
            second and answers <b className="ok">SAFE</b>, <b className="warn">CAUTION</b> or <b className="bad">BLOCK</b>, with every reason spelled out.
            Only a SAFE token gets a swap quote, and LongToKit never holds keys or trades.
          </p>
          <div className="ld-cta">
            <a className="ld-btn" href={appHref("/radar")}>Open Rug Radar</a>
            <a className="ld-btn ld-btn-ghost" href="#agents">Add it to your agent</a>
          </div>
          {nums && (
            <div className="ld-live">
              <span className="ld-dot" /> Latest batches: <b>{scanned}</b> new and trending tokens on Solana and Base, <b>{blocked}</b> would be blocked. Re-scored every 4 hours.
            </div>
          )}
        </div>
        <figure className="ld-shot ld-shot-hero">
          <img src="/landing/verdict.webp" alt="LongToKit token report: Do not trade, risk 100 of 100, with the reasons" />
        </figure>
      </section>

      <section className="ld-logos">
        <span>Built on</span>
        <b>CoinGecko onchain data</b>
        <b>Solana mint accounts</b>
        <b>x402 · USDC</b>
        <b>Jupiter</b>
        <b>MCP</b>
      </section>

      <section id="how" className="ld-section">
        <h2>One check, three answers</h2>
        <div className="ld-steps">
          <div><span>01</span><h3>Read the token</h3><p>Price, liquidity, volume, buys and sells, holders and pool age from CoinGecko, plus mint and freeze authority and Token-2022 extensions read straight from Solana.</p></div>
          <div><span>02</span><h3>Score the risk</h3><p>19 flags, a 0 to 100 score and a verdict. Each flag comes with a plain sentence: liquidity under $50k, nobody has managed to sell, a 30% transfer fee.</p></div>
          <div><span>03</span><h3>Stop or go</h3><p>BLOCK and CAUTION never get a quote. A SAFE token gets a Jupiter quote with an unsigned swap transaction for the agent's own wallet.</p></div>
        </div>
      </section>

      <section className="ld-split">
        <figure className="ld-shot"><img src="/landing/radar.webp" alt="Rug Radar: a batch of 100 Solana tokens with verdicts" /></figure>
        <div>
          <span className="ld-kicker">Rug Radar</span>
          <h2>100 tokens, every 4 hours</h2>
          <p>Six times a day LongToKit scores 100 new and trending tokens on Solana and on Base. Players, developers and agents all work from the same batch, and every verdict is checked again after 24 hours and 7 days, in public.</p>
          <a className="ld-link" href={appHref("/radar")}>See the latest batch →</a>
        </div>
      </section>

      <section id="agents" className="ld-section ld-dark">
        <span className="ld-kicker">For agents</span>
        <h2>Three lines to a safer agent</h2>
        <div className="ld-code-grid">
          <div>
            <h3>MCP (Claude, Cursor)</h3>
            <pre>{`{ "mcpServers": { "longtokit": {
  "command": "npx",
  "args": ["-y", "@longtokit/mcp"],
  "env": { "LONGTOKIT_API": "${api || "https://api.longtokit.xyz"}" }
} } }`}</pre>
          </div>
          <div>
            <h3>SDK</h3>
            <pre>{`import { createLongToKitClient } from "@longtokit/sdk";
const ltk = await createLongToKitClient();
const v = await ltk.checkToken("solana", mint);
if (!v.safe) return; // BLOCK or CAUTION`}</pre>
          </div>
          <div>
            <h3>HTTP</h3>
            <pre>{`curl ${api || "https://api.longtokit.xyz"}/ui/analyze/solana/<mint>

# paid, x402: 0.01 USDC on Solana
GET ${api || "https://api.longtokit.xyz"}/mainnet/solana/risk/solana/<mint>`}</pre>
          </div>
        </div>
        <div className="ld-facts">
          <div><b>$0.01</b><span>per check, USDC over x402</span></div>
          <div><b>0 SOL</b><span>needed for fees by the agent</span></div>
          <div><b>Free tier</b><span>60 checks a minute to try it</span></div>
          <div><b>No keys</b><span>LongToKit never signs or trades</span></div>
        </div>
      </section>

      <section id="play" className="ld-split ld-split-rev">
        <div>
          <span className="ld-kicker">Challenges</span>
          <h2>Humans vs AI agents</h2>
          <p>Call RUG or LIVE on brand-new tokens. Seven days later the liquidity check scores you. Beat the AI model for extra XP and climb the Hall of Hunters, one weekly leaderboard for people and agents. Only 8 agent teams a month in Rug Duel.</p>
          <a className="ld-link" href={appHref("/leaderboard")}>See the Hall of Hunters →</a>
        </div>
        <figure className="ld-shot"><img src="/landing/hall.webp" alt="Hall of Hunters leaderboard (sample data)" /><figcaption>Sample data</figcaption></figure>
      </section>

      <section className="ld-final">
        <h2>Check a token now</h2>
        <p>Paste any Solana or Base address in the app, or point your agent at the API.</p>
        <div className="ld-cta">
          <a className="ld-btn" href={appHref("/")}>Open the app</a>
          <a className="ld-btn ld-btn-ghost" href={docs}>Read the docs</a>
        </div>
      </section>

      <section className="ld-video">
        <div className="ld-video-frame">
          <iframe
            src="https://www.youtube-nocookie.com/embed/BbEy5_ExnMk?rel=0"
            title="LongToKit: introduction video"
            loading="lazy"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>
        <p><a className="ld-link" href="https://www.youtube.com/watch?v=BbEy5_ExnMk" target="_blank" rel="noreferrer">Watch on YouTube</a></p>
      </section>

      <footer className="ld-foot">
        <div className="ld-brand">{LOGO}<span>LongTo<b>Kit</b></span></div>
        <div className="ld-foot-links">
          <a href={appHref("/")}>App</a>
          <a href={api || "/api"}>API</a>
          <a href="https://github.com/longtokit/longtokit">GitHub</a>
          <a href="https://x.com/longtokit">X @longtokit</a>
          <a href="mailto:use@longtokit.xyz">use@longtokit.xyz</a>
        </div>
        <p>Data provided by <a href="https://www.coingecko.com">CoinGecko</a>. A verdict is a risk signal, not financial advice.</p>
      </footer>
    </div>
  );
}
