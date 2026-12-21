// Sign-In With Solana (Phantom): nonce → wallet signs a plain-text message → ed25519 check → HMAC session cookie.
// Signing a message costs nothing and moves no funds; the server never sees a private key.
import "server-only";
import { createHmac, createPublicKey, randomBytes, timingSafeEqual, verify } from "node:crypto";
import { base58 } from "@scure/base";
import type { NextRequest } from "next/server";
import { get, set } from "./store";

export const COOKIE = "ltk_session";
const SESSION_DAYS = 30;
const NONCE_TTL = 10 * 60;

const b64u = (b: Buffer) => b.toString("base64url");

async function secret(): Promise<Buffer> {
  const env = (process.env.SESSION_SECRET ?? "").trim();
  if (env.length >= 32) return Buffer.from(env);
  // dev fallback: a random secret kept in the store (set SESSION_SECRET in production)
  let s = await get<string>("meta:sessionSecret");
  if (!s) {
    s = randomBytes(32).toString("hex");
    await set("meta:sessionSecret", s);
  }
  return Buffer.from(s);
}

/**
 * Self-verifying nonce, alphanumeric only (SIWS / EIP-4361 require [A-Za-z0-9]{8,}):
 *   24 hex random + 12 hex expiry (ms) + 32 hex HMAC.  Works across serverless instances without shared storage;
 *   one-time use is enforced with a "used" marker in the store.
 */
export async function newNonce(): Promise<string> {
  const body = randomBytes(12).toString("hex") + (Date.now() + NONCE_TTL * 1000).toString(16).padStart(12, "0");
  return body + createHmac("sha256", await secret()).update(`nonce:${body}`).digest("hex").slice(0, 32);
}
async function nonceOk(n: string): Promise<boolean> {
  if (!/^[0-9a-f]{68}$/.test(n)) return false;
  const body = n.slice(0, 36);
  const exp = parseInt(n.slice(24, 36), 16);
  if (!exp || exp < Date.now()) return false;
  const want = createHmac("sha256", await secret()).update(`nonce:${body}`).digest("hex").slice(0, 32);
  if (!timingSafeEqual(Buffer.from(want), Buffer.from(n.slice(36)))) return false;
  if (await get(`used:${n}`)) return false;
  await set(`used:${n}`, 1, NONCE_TTL);
  return true;
}

/**
 * Sign-In With Solana message (Phantom validates it before showing the prompt):
 * domain = page host incl. port, URI origin = page origin (http on localhost), Version 1, alphanumeric nonce.
 * No "Chain ID" on purpose: it is optional, and Phantom refuses to sign when it differs from the wallet's network
 * (e.g. mainnet in the message while the wallet is in testnet/devnet mode). Sign-in only proves who owns the key.
 */
export function buildMessage(o: { domain: string; origin: string; address: string; nonce: string; issuedAt: string; expiresAt: string }) {
  return [
    `${o.domain} wants you to sign in with your Solana account:`,
    o.address,
    "",
    "Sign in to LongToKit to sync your watchlist and get alerts. This does not send a transaction or cost anything.",
    "",
    `URI: ${o.origin}`,
    "Version: 1",
    `Nonce: ${o.nonce}`,
    `Issued At: ${o.issuedAt}`,
    `Expiration Time: ${o.expiresAt}`,
  ].join("\n");
}
const SPKI_ED25519 = Buffer.from("302a300506032b6570032100", "hex");
export function verifyEd25519(address: string, message: string, signatureB58: string): boolean {
  try {
    const pub = Buffer.from(base58.decode(address));
    const sig = Buffer.from(base58.decode(signatureB58));
    if (pub.length !== 32 || sig.length !== 64) return false;
    const key = createPublicKey({ key: Buffer.concat([SPKI_ED25519, pub]), format: "der", type: "spki" });
    return verify(null, Buffer.from(message, "utf8"), key, sig);
  } catch {
    return false;
  }
}

/** Checks the signed SIWS message; returns the address or throws a readable error. */
export async function verifySignIn(host: string, address: string, message: string, signature: string): Promise<string> {
  const lines = message.split("\n");
  const domain = (lines[0] ?? "").replace(/ wants you to sign in with your Solana account:$/, "");
  if (domain !== host) throw new Error(`message is for ${domain}, not ${host}`);
  if (lines[1] !== address) throw new Error("address in message does not match");
  const field = (k: string) => lines.find((l) => l.startsWith(`${k}: `))?.slice(k.length + 2) ?? "";
  const exp = Date.parse(field("Expiration Time"));
  if (!exp || exp < Date.now()) throw new Error("sign-in message expired");
  const nonce = field("Nonce");
  if (!verifyEd25519(address, message, signature)) throw new Error("bad signature");
  if (!(await nonceOk(nonce))) throw new Error("nonce invalid, expired or already used");
  return address;
}

export async function makeCookie(address: string): Promise<{ value: string; maxAge: number }> {
  const payload = b64u(Buffer.from(JSON.stringify({ sub: address, exp: Date.now() + SESSION_DAYS * 864e5 })));
  const mac = b64u(createHmac("sha256", await secret()).update(payload).digest());
  return { value: `${payload}.${mac}`, maxAge: SESSION_DAYS * 86400 };
}

export async function sessionAddress(req: NextRequest): Promise<string | null> {
  const raw = req.cookies.get(COOKIE)?.value;
  if (!raw) return null;
  const [payload, mac] = raw.split(".");
  if (!payload || !mac) return null;
  const want = createHmac("sha256", await secret()).update(payload).digest();
  const got = Buffer.from(mac, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(payload, "base64url").toString()) as { sub: string; exp: number };
    return p.exp > Date.now() ? p.sub : null;
  } catch {
    return null;
  }
}

/** Host as the browser sees it (behind proxies too). */
export const originOf = (req: NextRequest) => {
  const proto = (req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")).split(",")[0].trim() || "https";
  return `${proto}://${hostOf(req)}`;
};
export const hostOf = (req: NextRequest) => (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host).split(",")[0].trim();
