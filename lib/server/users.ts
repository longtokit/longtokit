// User records: one per Solana wallet that signed in with Phantom.
import "server-only";
import { get, set } from "./store";

export type ServerWatchItem = { network: string; address: string; symbol: string; addedAt: number };
export type LastSeen = { verdict: string; score: number; flags: string[]; at: number };
export type UserRecord = {
  address: string;
  createdAt: number;
  watchlist: ServerWatchItem[];
  telegram?: { chatId: number; name?: string; linkedAt: number };
  /** verified with a 6-digit code (lib/server/email.ts); required to claim challenge prizes */
  email?: { address: string; verifiedAt: number };
  alerts: { enabled: boolean; scoreDelta: number };
  last: Record<string, LastSeen>;
  lastCheckAt?: number;
};

const key = (a: string) => `user:${a}`;
const INDEX = "users:index";

export async function getUser(address: string): Promise<UserRecord | null> {
  return get<UserRecord>(key(address));
}
export async function ensureUser(address: string): Promise<UserRecord> {
  const u = await getUser(address);
  if (u) return u;
  const fresh: UserRecord = { address, createdAt: Date.now(), watchlist: [], alerts: { enabled: true, scoreDelta: 20 }, last: {} };
  await saveUser(fresh);
  const idx = (await get<string[]>(INDEX)) ?? [];
  if (!idx.includes(address)) await set(INDEX, [...idx, address]);
  return fresh;
}
export async function saveUser(u: UserRecord) {
  await set(key(u.address), u);
}
export async function allUsers(): Promise<string[]> {
  return (await get<string[]>(INDEX)) ?? [];
}

/** Validate + normalise a watchlist coming from the browser. */
export function cleanWatchlist(raw: unknown): ServerWatchItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ServerWatchItem[] = [];
  const seen = new Set<string>();
  for (const r of raw.slice(0, 100)) {
    const network = String((r as ServerWatchItem)?.network ?? "").toLowerCase();
    let address = String((r as ServerWatchItem)?.address ?? "").trim();
    if (!/^[a-z0-9-]{2,20}$/.test(network)) continue;
    if (network === "solana") {
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) continue;
    } else {
      address = address.toLowerCase();
      if (!/^0x[0-9a-f]{40}$/.test(address)) continue;
    }
    if (seen.has(address)) continue;
    seen.add(address);
    out.push({ network, address, symbol: String((r as ServerWatchItem).symbol ?? "").slice(0, 24) || address.slice(0, 8), addedAt: Number((r as ServerWatchItem).addedAt) || Date.now() });
  }
  return out;
}
