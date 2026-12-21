import "server-only";

/**
 * Small per-IP fixed-window limiter for the free endpoints, so a public deployment cannot burn the
 * CoinGecko quota. Per server instance (good enough for a demo; use Upstash/Redis for real traffic).
 */
const WINDOW_MS = 60_000;
const LIMIT = Number(process.env.FREE_API_LIMIT_PER_MIN ?? 60);
const hits = new Map<string, { start: number; n: number }>();

export function rateLimit(ip: string): { ok: boolean; retryAfter: number } {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.start > WINDOW_MS) {
    hits.set(ip, { start: now, n: 1 });
    if (hits.size > 10_000) hits.clear();
    return { ok: true, retryAfter: 0 };
  }
  h.n++;
  return { ok: h.n <= LIMIT, retryAfter: Math.ceil((h.start + WINDOW_MS - now) / 1000) };
}

export const clientIp = (headers: Headers) => (headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || headers.get("x-real-ip") || "local";
