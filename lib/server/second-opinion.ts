// RugCheck + Jupiter signals for Solana tokens (best effort, cached 10 minutes, never fatal).
import "server-only";
import { parseJupiterToken, parseRugcheckSummary, type SecondOpinion } from "@/core/second-opinion";

const clean = (v?: string) => (v ?? "").replace(/\s+#.*$/, "").trim();
const RUGCHECK = clean(process.env.RUGCHECK_API_URL) || "https://api.rugcheck.xyz/v1";
const JUP_KEY = clean(process.env.JUPITER_API_KEY);
/**
 * Jupiter Developer Platform: one gateway at api.jup.ag. With JUPITER_API_KEY (free at portal.jup.ag) you get the
 * plan's rate limit; without a key api.jup.ag still answers keyless at a very low rate (lite-api.jup.ag is being retired).
 */
export const JUP_BASE = clean(process.env.JUPITER_API_URL) || "https://api.jup.ag";
export const JUP_KEYED = !!JUP_KEY;
export const jupHeaders = (): Record<string, string> => (JUP_KEY ? { "x-api-key": JUP_KEY } : {});

async function getJson(url: string, headers: Record<string, string> = {}, ms = 6000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { headers: { accept: "application/json", ...headers }, signal: ctrl.signal, cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

const TTL = 10 * 60_000;
const cache = new Map<string, { at: number; v: SecondOpinion }>();

export async function getSecondOpinion(mint: string): Promise<{ opinion: SecondOpinion; sources: string[] }> {
  const hit = cache.get(mint);
  if (hit && Date.now() - hit.at < TTL) return { opinion: hit.v, sources: sourcesOf(hit.v) };
  const [rc, jup] = await Promise.allSettled([
    getJson(`${RUGCHECK}/tokens/${mint}/report/summary`).then(parseRugcheckSummary),
    getJson(`${JUP_BASE}/tokens/v2/search?query=${mint}`, jupHeaders()).then((j) => parseJupiterToken(j, mint)),
  ]);
  const v: SecondOpinion = {};
  if (rc.status === "fulfilled" && rc.value) v.rugcheck = rc.value;
  if (jup.status === "fulfilled" && jup.value) v.jupiter = jup.value;
  cache.set(mint, { at: Date.now(), v });
  return { opinion: v, sources: sourcesOf(v) };
}
const sourcesOf = (v: SecondOpinion) => [v.rugcheck ? "RugCheck" : "", v.jupiter ? "Jupiter" : ""].filter(Boolean);
