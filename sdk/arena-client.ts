/**
 * Agent Arena without a browser: an agent signs in with its own Solana key and registers its team.
 * Same API as the Arena page (Sign-In With Solana, then POST /api/challenges/arena). No dependencies, Node 20+.
 * The key never leaves the process: only the signature of the sign-in text is sent.
 */
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, type KeyObject } from "node:crypto";

export const ARENA_REPO = "longtokit/agent-arena-mono-repo";
export const ARENA_FRAMEWORKS = ["mcp", "solana-agent-kit", "sdk", "eliza", "goat", "other"] as const;
export type ArenaFramework = (typeof ARENA_FRAMEWORKS)[number];
export type ArenaTeamInput = { name: string; framework: string; repo?: string; demo?: string; about?: string };
export type ArenaTeam = ArenaTeamInput & { id: string; owner: string };

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function toBase58(b: Uint8Array): string {
  let n = BigInt(`0x${Buffer.from(b).toString("hex") || "0"}`);
  let s = "";
  for (; n > 0n; n /= 58n) s = B58[Number(n % 58n)] + s;
  for (const x of b) {
    if (x) break;
    s = `1${s}`;
  }
  return s;
}
export function fromBase58(s: string): Uint8Array {
  let n = 0n;
  for (const c of s) {
    const i = B58.indexOf(c);
    if (i < 0) throw new Error("not a base58 string");
    n = n * 58n + BigInt(i);
  }
  const hex = n.toString(16);
  const body = n ? Buffer.from(hex.length % 2 ? `0${hex}` : hex, "hex") : Buffer.alloc(0);
  return Buffer.concat([Buffer.alloc(s.match(/^1*/)![0].length), body]);
}

export type AgentWallet = { address: string; key: KeyObject };
const PKCS8 = Buffer.from("302e020100300506032b657004220420", "hex");
/** base58 64-byte Solana keypair, the format of SOLANA_AGENT_PRIVATE_KEY and of Phantom's export. */
export function walletFromSecret(secret: string): AgentWallet {
  let raw: Uint8Array;
  try {
    raw = fromBase58(secret.trim());
  } catch {
    raw = new Uint8Array();
  }
  if (raw.length !== 64) throw new Error("SOLANA_AGENT_PRIVATE_KEY must be a base58 64-byte Solana keypair");
  const key = createPrivateKey({ key: Buffer.concat([PKCS8, raw.subarray(0, 32)]), format: "der", type: "pkcs8" });
  const pub = createPublicKey(key).export({ format: "der", type: "spki" }).subarray(-32);
  if (!Buffer.from(raw.subarray(32)).equals(pub)) throw new Error("SOLANA_AGENT_PRIVATE_KEY is damaged: its two halves do not match");
  return { address: toBase58(pub), key };
}
export function newWalletSecret(): string {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const seed = privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32);
  return toBase58(Buffer.concat([seed, publicKey.export({ format: "der", type: "spki" }).subarray(-32)]));
}

/** The rules the server applies, checked before anything is written or sent. */
export function checkTeamName(name: string): string {
  const n = name.replace(/\s+/g, " ").trim();
  if (n.length < 3 || n.length > 32 || !/^[\p{L}\p{N} ._-]+$/u.test(n)) throw new Error("team name: 3-32 characters, letters, digits, spaces and . _ - only");
  return n;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

export function createArenaClient(o: { api?: string; secret?: string } = {}) {
  const api = (o.api || process.env.LONGTOKIT_API || "https://api.longtokit.xyz").replace(/\/+$/, "");
  const wallet = o.secret ? walletFromSecret(o.secret) : null;
  let cookie = "";

  async function call(path: string, body?: unknown): Promise<{ json: Json; res: Response }> {
    let res: Response;
    try {
      res = await fetch(`${api}${path}`, {
        method: body ? "POST" : "GET",
        headers: { accept: "application/json", ...(cookie ? { cookie } : {}), ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(30_000),
      });
    } catch (e) {
      throw new Error(`cannot reach ${api}: ${(e as Error).message}`);
    }
    const json: Json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`LongToKit ${res.status}: ${json.error ?? "unexpected answer"}`);
    return { json, res };
  }

  async function signIn() {
    if (cookie) return;
    if (!wallet) throw new Error("no wallet: set SOLANA_AGENT_PRIVATE_KEY");
    const { json } = await call(`/api/auth/nonce?address=${wallet.address}`);
    const message = String(json.message ?? "");
    // Only ever sign LongToKit's sign-in text, for this wallet and this host
    if (!message.startsWith(`${new URL(api).host} wants you to sign in with your Solana account:\n${wallet.address}\n`)) throw new Error("unexpected sign-in text from the server: not signed");
    const signature = toBase58(sign(null, Buffer.from(message, "utf8"), wallet.key));
    const { res } = await call("/api/auth/verify", { address: wallet.address, message, signature });
    cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
    if (!cookie) throw new Error("sign-in gave no session");
  }

  return {
    api,
    address: wallet?.address ?? null,
    /** Season, boards, and (with a wallet) your own team. */
    async state(): Promise<Json> {
      if (wallet) await signIn();
      return (await call("/api/challenges/arena")).json;
    },
    /** Creates the wallet's team, or edits it. One team per wallet; fields left out keep their value. */
    async saveTeam(t: Partial<ArenaTeamInput>): Promise<{ team: ArenaTeam; created: boolean }> {
      const mine = (await this.state()).me?.team as ArenaTeam | null;
      const pick = (k: keyof ArenaTeamInput) => t[k] ?? mine?.[k];
      const body = { action: "team", name: checkTeamName(pick("name") ?? ""), framework: pick("framework") ?? "mcp", repo: pick("repo"), demo: pick("demo"), about: pick("about") };
      return { team: (await call("/api/challenges/arena", body)).json.team, created: !mine };
    },
    /** New Rug Duel key for the team. The previous key stops working. */
    async newDuelKey(): Promise<string> {
      await signIn();
      const key = (await call("/api/challenges/duel", { action: "key" })).json.key;
      if (!/^ltkd_/.test(String(key))) throw new Error("the server returned no duel key");
      return key;
    },
  };
}
