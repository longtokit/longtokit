// Which provider answers: CoinGecko, CoinMarketCap, or "auto" (CoinGecko first, CoinMarketCap while CoinGecko is out of calls).
// The admin page (/admin) saves the mode in the store; DATA_SOURCE is the default until then.
import "server-only";
import { LimitError } from "./http-error";
import { del, get, set } from "./store";

export type Source = "coingecko" | "coinmarketcap";
export type Mode = "auto" | Source;
export const MODES: Mode[] = ["auto", "coingecko", "coinmarketcap"];
type Down = { kind: "quota" | "rate"; until: number; at: number; message: string };
type Config = { mode: Mode; by?: string; at?: number };

const clean = (v?: string) => (v ?? "").replace(/\s+#.*$/, "").trim();
export const HAS_CG = clean(process.env.COINGECKO_API_KEY).length > 0;
export const HAS_CMC = clean(process.env.COINMARKETCAP_API_KEY).length > 0;
const isMode = (v: unknown): v is Mode => MODES.includes(v as Mode);
const envMode = clean(process.env.DATA_SOURCE).toLowerCase();
const DEFAULT_MODE: Mode = isMode(envMode) ? envMode : "auto";

const K_MODE = "cfg:data-source";
const K_DOWN = "cfg:coingecko-down";
/** CoinGecko is tried again after this long. Credits reset monthly, so a used-up plan is only probed a few times a day. */
const COOLDOWN = { quota: 6 * 3600_000, rate: 10 * 60_000 };
const REFRESH_MS = 20_000;

let state: { at: number; cfg: Config; down: Down | null } | null = null;
let loading: Promise<{ cfg: Config; down: Down | null }> | null = null;

export async function sourceState(fresh = false): Promise<{ cfg: Config; down: Down | null }> {
  if (!fresh && state && Date.now() - state.at < REFRESH_MS) return state;
  loading ??= (async () => {
    try {
      const [cfg, down] = await Promise.all([get<Config>(K_MODE), get<Down>(K_DOWN)]);
      state = { at: Date.now(), cfg: cfg && isMode(cfg.mode) ? cfg : { mode: DEFAULT_MODE }, down: down && down.until > Date.now() ? down : null };
    } catch {
      // store unreachable: keep what this instance knows
      state = { at: Date.now(), cfg: state?.cfg ?? { mode: DEFAULT_MODE }, down: state?.down ?? null };
    }
    return state;
  })().finally(() => (loading = null));
  return loading;
}

const pick = (cfg: Config, down: Down | null): Source => {
  if (cfg.mode !== "auto") return cfg.mode;
  if (!HAS_CMC) return "coingecko";
  return !HAS_CG || (down && down.until > Date.now()) ? "coinmarketcap" : "coingecko";
};
export async function activeSource(): Promise<Source> {
  const s = await sourceState();
  return pick(s.cfg, s.down);
}
/** May a refused CoinGecko call be answered by CoinMarketCap? */
export const canFallBack = async () => HAS_CMC && (await sourceState()).cfg.mode === "auto";

async function markDown(e: LimitError) {
  const known = state?.down;
  if (known && known.until > Date.now() && (known.kind === "quota" || e.kind === "rate")) return;
  const now = Date.now();
  const down: Down = { kind: e.kind, at: now, until: now + COOLDOWN[e.kind], message: e.message.slice(0, 200) };
  if (state) state.down = down;
  console.warn(`[data-source] CoinGecko ${e.kind} limit: using CoinMarketCap until ${new Date(down.until).toISOString()}`);
  await set(K_DOWN, down, Math.ceil(COOLDOWN[e.kind] / 1000)).catch(() => undefined);
}

/** Run the request on the active provider; in auto mode move to CoinMarketCap when CoinGecko is out of calls. */
export async function viaSource<T>(run: Record<Source, () => Promise<T>>): Promise<T> {
  if ((await activeSource()) === "coinmarketcap") return run.coinmarketcap();
  try {
    return await run.coingecko();
  } catch (e) {
    if (!(e instanceof LimitError) || e.source !== "coingecko" || !(await canFallBack())) throw e;
    await markDown(e);
    return run.coinmarketcap();
  }
}

export async function setMode(mode: Mode, by: string) {
  await set(K_MODE, { mode, by, at: Date.now() } satisfies Config);
  return sourceState(true);
}
export async function clearDown() {
  await del(K_DOWN);
  return sourceState(true);
}
export async function sourceStatus() {
  const s = await sourceState(true);
  return { mode: s.cfg.mode, changedAt: s.cfg.at ?? null, active: pick(s.cfg, s.down), down: s.down, keys: { coingecko: HAS_CG, coinmarketcap: HAS_CMC } };
}

/** Wallets allowed to change settings: ADMIN_WALLETS (comma separated Solana addresses). */
export const adminWallets = () => clean(process.env.ADMIN_WALLETS).split(",").map((s) => s.trim()).filter(Boolean);
