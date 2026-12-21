// Tiny key-value store for user data (watchlists, alert settings).
//   - Upstash Redis / Vercel KV (REST) when KV_REST_API_URL + KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL/_TOKEN) are set
//   - otherwise a JSON file in .data/store.json (local dev; not persistent on serverless hosts)
import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";

const clean = (v?: string) => (v ?? "").replace(/\s+#.*$/, "").trim();
const KV_URL = clean(process.env.KV_REST_API_URL) || clean(process.env.UPSTASH_REDIS_REST_URL);
const KV_TOKEN = clean(process.env.KV_REST_API_TOKEN) || clean(process.env.UPSTASH_REDIS_REST_TOKEN);
const FILE = path.join(clean(process.env.LONGTOKIT_DATA_DIR) || path.join(process.cwd(), ".data"), "store.json");

export const STORE_KIND: "kv" | "file" = KV_URL && KV_TOKEN ? "kv" : "file";

async function kv(cmd: (string | number)[]) {
  const r = await fetch(KV_URL, { method: "POST", headers: { authorization: `Bearer ${KV_TOKEN}`, "content-type": "application/json" }, body: JSON.stringify(cmd), cache: "no-store" });
  const j = (await r.json().catch(() => ({}))) as { result?: unknown; error?: string };
  if (!r.ok || j.error) throw new Error(`KV ${r.status}: ${j.error ?? "error"}`);
  return j.result;
}

type FileDb = Record<string, { v: unknown; exp?: number }>;
let mem: FileDb | null = null;
let chain: Promise<unknown> = Promise.resolve();
async function load(): Promise<FileDb> {
  if (mem) return mem;
  try {
    mem = JSON.parse(await fs.readFile(FILE, "utf8")) as FileDb;
  } catch {
    mem = {};
  }
  return mem;
}
async function save() {
  try {
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    await fs.writeFile(FILE, JSON.stringify(mem));
  } catch {
    /* read-only filesystem (serverless): keep in memory */
  }
}
/** serialize file writes so concurrent requests don't clobber each other */
const locked = <T>(fn: () => Promise<T>): Promise<T> => {
  const p = chain.then(fn, fn);
  chain = p.catch(() => undefined);
  return p;
};

export async function get<T>(key: string): Promise<T | null> {
  if (STORE_KIND === "kv") {
    const v = await kv(["GET", key]);
    return typeof v === "string" ? (JSON.parse(v) as T) : null;
  }
  const db = await load();
  const e = db[key];
  if (!e) return null;
  if (e.exp && e.exp < Date.now()) {
    delete db[key];
    return null;
  }
  return e.v as T;
}

export async function set(key: string, value: unknown, ttlSec?: number): Promise<void> {
  if (STORE_KIND === "kv") {
    await kv(ttlSec ? ["SET", key, JSON.stringify(value), "EX", ttlSec] : ["SET", key, JSON.stringify(value)]);
    return;
  }
  await locked(async () => {
    const db = await load();
    db[key] = { v: value, exp: ttlSec ? Date.now() + ttlSec * 1000 : undefined };
    await save();
  });
}

export async function del(key: string): Promise<void> {
  if (STORE_KIND === "kv") {
    await kv(["DEL", key]);
    return;
  }
  await locked(async () => {
    const db = await load();
    delete db[key];
    await save();
  });
}

/** get-and-delete (one-time nonces / link codes) */
export async function take<T>(key: string): Promise<T | null> {
  const v = await get<T>(key);
  if (v !== null) await del(key);
  return v;
}

// ---- counters (hash) and append-only lists, for /stats and the accuracy tracker ----
export async function hincr(key: string, fields: Record<string, number>): Promise<void> {
  const entries = Object.entries(fields).filter(([, n]) => n);
  if (!entries.length) return;
  if (STORE_KIND === "kv") {
    await Promise.all(entries.map(([f, n]) => kv(["HINCRBY", key, f, n])));
    return;
  }
  await locked(async () => {
    const db = await load();
    const cur = ((db[key]?.v as Record<string, number>) ?? {}) as Record<string, number>;
    for (const [f, n] of entries) cur[f] = (cur[f] ?? 0) + n;
    db[key] = { v: cur };
    await save();
  });
}
export async function hgetall(key: string): Promise<Record<string, number>> {
  if (STORE_KIND === "kv") {
    const arr = (await kv(["HGETALL", key])) as string[] | null;
    const out: Record<string, number> = {};
    for (let i = 0; arr && i < arr.length; i += 2) out[arr[i]] = Number(arr[i + 1]);
    return out;
  }
  return ((await load())[key]?.v as Record<string, number>) ?? {};
}
export async function listPush(key: string, value: string): Promise<void> {
  if (STORE_KIND === "kv") {
    await kv(["RPUSH", key, value]);
    return;
  }
  await locked(async () => {
    const db = await load();
    const cur = (db[key]?.v as string[]) ?? [];
    cur.push(value);
    db[key] = { v: cur };
    await save();
  });
}
export async function listAll(key: string): Promise<string[]> {
  if (STORE_KIND === "kv") return ((await kv(["LRANGE", key, 0, -1])) as string[] | null) ?? [];
  return ((await load())[key]?.v as string[]) ?? [];
}
/** set only if absent; returns true when written */
export async function setNx(key: string, value: unknown): Promise<boolean> {
  if (STORE_KIND === "kv") return (await kv(["SET", key, JSON.stringify(value), "NX"])) === "OK";
  return locked(async () => {
    const db = await load();
    if (db[key]) return false;
    db[key] = { v: value };
    await save();
    return true;
  });
}

// ---- sets (unique counts) ----
/** add a member; returns true when it was new */
export async function sadd(key: string, member: string): Promise<boolean> {
  if (STORE_KIND === "kv") return Number(await kv(["SADD", key, member])) === 1;
  return locked(async () => {
    const db = await load();
    const cur = (db[key]?.v as string[]) ?? [];
    if (cur.includes(member)) return false;
    cur.push(member);
    db[key] = { v: cur };
    await save();
    return true;
  });
}
/** remove a member; returns true when it was present */
export async function srem(key: string, member: string): Promise<boolean> {
  if (STORE_KIND === "kv") return Number(await kv(["SREM", key, member])) === 1;
  return locked(async () => {
    const db = await load();
    const cur = (db[key]?.v as string[]) ?? [];
    if (!cur.includes(member)) return false;
    db[key] = { v: cur.filter((m) => m !== member) };
    await save();
    return true;
  });
}
/** all members of a set */
export async function smembers(key: string): Promise<string[]> {
  if (STORE_KIND === "kv") return ((await kv(["SMEMBERS", key])) as string[] | null) ?? [];
  return ((await load())[key]?.v as string[]) ?? [];
}
