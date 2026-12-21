// Agent Arena: pure rules (no I/O), shared by the server, the UI and the tests. See docs/challenges/03.
// Teams build agents that call the PAID LongToKit API with their team id (LONGTOKIT_CLIENT_ID=arena-…).
// Only settled x402 payments count, so every point costs real USDC (mainnet) and cannot be farmed for free.

export const ARENA = {
  idPattern: /^arena-[a-z0-9]{10}$/,
  /** weights out of 100: auto (usage) 50, judges 50 */
  weights: { uniqueTokens: 30, blocks: 20, completeness: 30, creativity: 20 },
  frameworks: ["mcp", "solana-agent-kit", "sdk", "eliza", "goat", "other"] as const,
} as const;
export type Framework = (typeof ARENA.frameworks)[number];
export type ArenaTier = "mainnet" | "testnet";

export type Team = {
  id: string;
  owner: string;
  name: string;
  framework: Framework;
  repo?: string;
  demo?: string;
  about?: string;
  createdAt: number;
  updatedAt: number;
  judge?: { completeness: number; creativity: number; note?: string; by: string; at: number };
};

export type TeamStats = {
  /** settled paid calls */
  paid: number;
  /** USDC paid, in micro units (1 USDC = 1e6) */
  usdcMicro: number;
  /** distinct tokens checked through paid calls */
  uniqueTokens: number;
  /** distinct tokens the agent was stopped from buying (paid quote answered allowed:false) */
  blocks: number;
  /** distinct payer wallets */
  payers: number;
  lastAt: number;
};
export const emptyStats = (): TeamStats => ({ paid: 0, usdcMicro: 0, uniqueTokens: 0, blocks: 0, payers: 0, lastAt: 0 });

/** Validate a team form from the browser. Returns clean fields or throws a readable message. */
export function cleanTeam(raw: unknown): Pick<Team, "name" | "framework" | "repo" | "demo" | "about"> {
  const r = (raw ?? {}) as Record<string, unknown>;
  const name = String(r.name ?? "").replace(/\s+/g, " ").trim();
  if (name.length < 3 || name.length > 32) throw new Error("team name must be 3–32 characters");
  if (!/^[\p{L}\p{N} ._-]+$/u.test(name)) throw new Error("team name: letters, digits, space . _ - only");
  const framework = String(r.framework ?? "other") as Framework;
  if (!(ARENA.frameworks as readonly string[]).includes(framework)) throw new Error("unknown framework");
  const url = (v: unknown, field: string) => {
    const s = String(v ?? "").trim();
    if (!s) return undefined;
    let u: URL;
    try {
      u = new URL(s);
    } catch {
      throw new Error(`${field} must be a URL`);
    }
    if (u.protocol !== "https:") throw new Error(`${field} must start with https://`);
    return u.toString().slice(0, 200);
  };
  const about = String(r.about ?? "").trim().slice(0, 280) || undefined;
  return { name, framework, repo: url(r.repo, "repo"), demo: url(r.demo, "demo"), about };
}

export function cleanJudge(raw: unknown): { completeness: number; creativity: number; note?: string } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const c = Number(r.completeness);
  const k = Number(r.creativity);
  if (!Number.isFinite(c) || c < 0 || c > ARENA.weights.completeness) throw new Error(`completeness must be 0–${ARENA.weights.completeness}`);
  if (!Number.isFinite(k) || k < 0 || k > ARENA.weights.creativity) throw new Error(`creativity must be 0–${ARENA.weights.creativity}`);
  return { completeness: Math.round(c * 10) / 10, creativity: Math.round(k * 10) / 10, note: String(r.note ?? "").trim().slice(0, 280) || undefined };
}

/**
 * What one settled paid call contributes, read from the request URL and the JSON the handler returned.
 * mint: the token checked; blocked: the agent asked for a swap quote and was refused (verdict not SAFE).
 */
export function eventFrom(url: string, body: unknown): { mint: string | null; verdict: string | null; blocked: boolean } {
  const u = new URL(url, "http://x");
  const b = (body ?? {}) as { token?: string; verdict?: string; allowed?: boolean; risk?: { verdict?: string } };
  const isQuote = /\/quote\/?$/.test(u.pathname);
  const parts = u.pathname.split("/").filter(Boolean);
  const fromPath = parts.length >= 2 ? decodeURIComponent(parts[parts.length - 1]) : null;
  const mint = (isQuote ? u.searchParams.get("outputMint") : (b.token ?? fromPath)) || null;
  const verdict = b.risk?.verdict ?? b.verdict ?? null;
  return { mint: mint ? mint.trim() : null, verdict, blocked: isQuote && b.allowed === false };
}

export type Scored = { team: Team; stats: TeamStats; auto: number; judge: number | null; total: number };

/** Usage points are relative to the best team (30 for the most distinct tokens, 20 for the most blocks). */
export function scoreTeams(rows: { team: Team; stats: TeamStats }[]): Scored[] {
  const maxU = Math.max(0, ...rows.map((r) => r.stats.uniqueTokens));
  const maxB = Math.max(0, ...rows.map((r) => r.stats.blocks));
  const W = ARENA.weights;
  const out = rows.map(({ team, stats }) => {
    const auto = (maxU ? (W.uniqueTokens * stats.uniqueTokens) / maxU : 0) + (maxB ? (W.blocks * stats.blocks) / maxB : 0);
    const judge = team.judge ? team.judge.completeness + team.judge.creativity : null;
    const r1 = (n: number) => Math.round(n * 10) / 10;
    return { team, stats, auto: r1(auto), judge, total: r1(auto + (judge ?? 0)) };
  });
  return out.sort((a, b) => b.total - a.total || b.stats.uniqueTokens - a.stats.uniqueTokens || b.stats.blocks - a.stats.blocks || a.team.createdAt - b.team.createdAt);
}

export type Season = { name: string; start: number; end: number };
export function seasonPhase(s: Season, now: number): "upcoming" | "live" | "ended" {
  return now < s.start ? "upcoming" : now < s.end ? "live" : "ended";
}
