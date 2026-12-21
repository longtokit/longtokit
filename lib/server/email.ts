// Email: verification codes for prize claims (and later, notices). Provider: Resend (RESEND_API_KEY + EMAIL_FROM).
// Without a provider: in development the code is returned to the caller so the flow can be tested; in production it refuses.
import "server-only";
import { createHash, randomInt } from "node:crypto";
import { cleanEmail } from "@/core/prizes";
import { del, get, set } from "./store";
import { ensureUser, saveUser } from "./users";

const clean = (v?: string) => (v ?? "").replace(/\s+#.*$/, "").trim();
const KEY = clean(process.env.RESEND_API_KEY);
const FROM = clean(process.env.EMAIL_FROM);
export const EMAIL_ON = !!(KEY && FROM);
const DEV = process.env.NODE_ENV !== "production";
const CODE_TTL = 15 * 60;
const RESEND_GAP = 60;
const MAX_TRIES = 5;

export async function sendEmail(to: string, subject: string, text: string) {
  if (!EMAIL_ON) throw new Error("email is not configured on this server (RESEND_API_KEY, EMAIL_FROM)");
  const r = await fetch(clean(process.env.RESEND_API_URL) || "https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], subject, text }),
    cache: "no-store",
  });
  if (!r.ok) throw new Error(`email provider ${r.status}: ${(await r.text().catch(() => "")).slice(0, 160)}`);
}

export class EmailError extends Error {
  constructor(msg: string, public status = 400) {
    super(msg);
  }
}
const hash = (wallet: string, code: string) => createHash("sha256").update(`${wallet}:${code}`).digest("hex");
type Pending = { email: string; h: string; exp: number; tries: number };

/** Send a 6-digit code to the address. One send per minute per wallet; the code lives 15 minutes. */
export async function startEmailVerify(wallet: string, raw: unknown): Promise<{ sent: true; email: string; devCode?: string }> {
  let email: string;
  try {
    email = cleanEmail(raw);
  } catch (e) {
    throw new EmailError((e as Error).message);
  }
  if (await get(`emailsend:${wallet}`)) throw new EmailError("please wait a minute before asking for another code", 429);
  if (!EMAIL_ON && !DEV) throw new EmailError("email is not configured on this server", 503);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await set(`emailcode:${wallet}`, { email, h: hash(wallet, code), exp: Date.now() + CODE_TTL * 1000, tries: 0 } satisfies Pending, CODE_TTL);
  await set(`emailsend:${wallet}`, 1, RESEND_GAP);
  if (EMAIL_ON) {
    await sendEmail(email, "LongToKit verification code", `Your LongToKit code is ${code}\n\nIt expires in 15 minutes. If you did not ask for it, ignore this email.\n\nWallet: ${wallet}`);
    return { sent: true, email };
  }
  return { sent: true, email, devCode: code }; // development only: no provider configured
}

export async function confirmEmail(wallet: string, code: unknown) {
  const p = await get<Pending>(`emailcode:${wallet}`);
  if (!p || p.exp < Date.now()) throw new EmailError("no pending code: send a new one");
  if (p.tries >= MAX_TRIES) {
    await del(`emailcode:${wallet}`);
    throw new EmailError("too many wrong codes: send a new one", 429);
  }
  if (hash(wallet, String(code ?? "").trim()) !== p.h) {
    await set(`emailcode:${wallet}`, { ...p, tries: p.tries + 1 }, Math.max(1, Math.round((p.exp - Date.now()) / 1000)));
    throw new EmailError(`wrong code (${MAX_TRIES - p.tries - 1} tries left)`);
  }
  await del(`emailcode:${wallet}`);
  const u = await ensureUser(wallet);
  u.email = { address: p.email, verifiedAt: Date.now() };
  await saveUser(u);
  return u.email;
}

export async function removeEmail(wallet: string) {
  const u = await ensureUser(wallet);
  delete u.email;
  await saveUser(u);
}
