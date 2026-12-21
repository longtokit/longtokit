// Prize claims, shared by every challenge. A claim is allowed only when results are final, the caller's wallet is the
// winner (or owns the winning agent team), Telegram is linked AND an email is verified. Judges then pay and mark it paid.
//
// Keys
//   prize:claim:{challenge}:{season}:{prizeId}   Claim JSON (one claim per prize)
import "server-only";
import { claimBlockers, maskEmail, type Identity, type Prize } from "@/core/prizes";
import { get, set } from "./store";
import { getUser } from "./users";
import { esc, sendMessage, TELEGRAM_ON } from "./telegram";
import { EMAIL_ON, sendEmail } from "./email";

export type Claim = {
  challenge: string;
  season: string;
  prizeId: string;
  reward: string;
  wallet: string;
  player: { side: "human" | "agent"; id: string; name: string };
  email: string;
  telegram: { chatId: number; name?: string };
  claimedAt: number;
  status: "claimed" | "paid";
  paid?: { tx: string; by: string; at: number };
};

export class PrizeError extends Error {
  constructor(msg: string, public status = 400) {
    super(msg);
  }
}

export async function identity(wallet: string): Promise<Identity & { telegramName?: string | null; emailMasked?: string | null }> {
  const u = await getUser(wallet);
  return { telegram: !!u?.telegram, email: !!u?.email?.verifiedAt, telegramName: u?.telegram?.name ?? null, emailMasked: u?.email ? maskEmail(u.email.address) : null };
}

const key = (c: string, s: string, p: string) => `prize:claim:${c}:${s}:${p}`;
export const getClaim = (c: string, s: string, p: string) => get<Claim>(key(c, s, p));

const BLOCKER_TEXT: Record<string, string> = {
  not_final: "results are not final yet",
  not_winner: "this wallet did not win this prize",
  claimed: "this prize was already claimed",
  telegram: "link Telegram first",
  email: "verify an email first",
};

export async function claimPrize(o: { challenge: string; season: string; seasonName: string; prize: Prize; final: boolean; winner: Claim["player"] | null; ownerWallet: string | null; wallet: string }) {
  const id = await identity(o.wallet);
  const existing = await getClaim(o.challenge, o.season, o.prize.id);
  const blockers = claimBlockers({ final: o.final, isWinner: !!o.winner && o.ownerWallet === o.wallet, claimed: !!existing, identity: id });
  if (blockers.length) throw new PrizeError(BLOCKER_TEXT[blockers[0]], blockers[0] === "not_winner" ? 403 : 409);
  const u = (await getUser(o.wallet))!;
  const claim: Claim = {
    challenge: o.challenge,
    season: o.season,
    prizeId: o.prize.id,
    reward: o.prize.reward,
    wallet: o.wallet,
    player: o.winner!,
    email: u.email!.address,
    telegram: { chatId: u.telegram!.chatId, name: u.telegram!.name },
    claimedAt: Date.now(),
    status: "claimed",
  };
  await set(key(o.challenge, o.season, o.prize.id), claim);
  const line = `${o.seasonName} · ${o.prize.side === "all" ? "overall" : o.prize.side === "human" ? "humans" : "agents"} #${o.prize.rank} · ${o.prize.reward}`;
  if (TELEGRAM_ON) await sendMessage(claim.telegram.chatId, `🏆 <b>Prize claimed</b>\n${esc(line)}\nWinner: ${esc(o.winner!.name)}\n\nThe judges will pay it to this wallet and confirm here.`).catch(() => undefined);
  if (EMAIL_ON) await sendEmail(claim.email, "LongToKit prize claimed", `Prize claimed: ${line}\nWinner: ${o.winner!.name}\nWallet: ${o.wallet}\n\nThe judges will pay it to this wallet and confirm by Telegram and email.`).catch(() => undefined);
  return claim;
}

export async function markPaid(judge: string, challenge: string, season: string, prizeId: string, tx: unknown) {
  const c = await getClaim(challenge, season, prizeId);
  if (!c) throw new PrizeError("no claim for this prize", 404);
  const t = String(tx ?? "").trim().slice(0, 120);
  if (!t) throw new PrizeError("enter the payment transaction (or a note)");
  c.status = "paid";
  c.paid = { tx: t, by: judge, at: Date.now() };
  await set(key(challenge, season, prizeId), c);
  if (TELEGRAM_ON) await sendMessage(c.telegram.chatId, `✅ <b>Prize paid</b>: ${esc(c.reward)}\nTransaction: <code>${esc(t)}</code>`).catch(() => undefined);
  if (EMAIL_ON) await sendEmail(c.email, "LongToKit prize paid", `Your prize (${c.reward}) was paid.\nTransaction: ${t}`).catch(() => undefined);
  return c;
}

/** Public view of a claim (no email, no chat id). */
export const publicClaim = (c: Claim | null) => (c ? { status: c.status, claimedAt: c.claimedAt, paidTx: c.paid?.tx ?? null, paidAt: c.paid?.at ?? null } : null);
