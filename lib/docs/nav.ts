// The docs' table of contents: one entry per file in content/docs (slug "" is the welcome page).
// Order here is the order of the sidebar, and of the previous / next links at the bottom of each page.

export type DocLink = { slug: string; title: string };
export type DocSection = { title: string; items: DocLink[] };

export const DOCS_NAV: DocSection[] = [
  {
    title: "Getting started",
    items: [
      { slug: "", title: "Welcome to LongToKit" },
      { slug: "quickstart", title: "Quickstart" },
      { slug: "verdicts", title: "How the risk check works" },
      { slug: "sign-in", title: "Sign-in and wallets" },
    ],
  },
  {
    title: "The app",
    items: [
      { slug: "token-check", title: "Check a token" },
      { slug: "rug-radar", title: "Rug Radar" },
      { slug: "launch-health", title: "Launch health" },
      { slug: "watchlist", title: "Watchlist and alerts" },
      { slug: "stats", title: "Accuracy stats" },
    ],
  },
  {
    title: "Agents",
    items: [
      { slug: "agents", title: "How agents use LongToKit" },
      { slug: "mcp", title: "MCP server" },
      { slug: "sdk", title: "TypeScript SDK" },
      { slug: "solana-agent-kit", title: "Solana Agent Kit plugin" },
      { slug: "http-api", title: "HTTP API" },
      { slug: "safe-swap", title: "Safe swap quotes" },
      { slug: "payments", title: "Paying with x402" },
      { slug: "tiers", title: "Tiers and prices" },
    ],
  },
  {
    title: "Challenges",
    items: [
      { slug: "challenges", title: "Overview" },
      { slug: "rug-hunter", title: "Rug Hunter Weekly" },
      { slug: "rug-duel", title: "Rug Duel" },
      { slug: "agent-arena", title: "Agent Arena" },
      { slug: "leaderboard", title: "Hall of Hunters" },
    ],
  },
  {
    title: "Reference",
    items: [
      { slug: "api-reference", title: "API reference" },
      { slug: "risk-flags", title: "Risk flags" },
      { slug: "self-host", title: "Run it yourself" },
      { slug: "security", title: "Security" },
      { slug: "faq", title: "FAQ" },
      { slug: "changelog", title: "Changelog" },
    ],
  },
];

export const DOCS_FLAT: (DocLink & { section: string })[] = DOCS_NAV.flatMap((s) => s.items.map((i) => ({ ...i, section: s.title })));

/** The file in content/docs for a slug ("" → welcome.md). */
export const fileOf = (slug: string) => (slug === "" ? "welcome" : slug);
