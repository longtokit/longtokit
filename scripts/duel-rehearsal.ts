// Rug Duel prize-claim rehearsal (LOCAL ONLY). Seeds a finished season "TEST" whose prize "test" is won by your
// Phantom wallet, so you can walk the real claim flow in the browser today (no waiting 7 days):
//   sign in → see "You won" → link Telegram → verify email → Claim → (as judge) Mark paid.
//
//   npm run duel:rehearsal                         seed, winner = first wallet in CHALLENGE_JUDGES
//   npm run duel:rehearsal -- --wallet <address>   seed for another wallet
//   npm run duel:rehearsal -- --fake-telegram      also mark Telegram as linked (when TELEGRAM_BOT_TOKEN is not set)
//   npm run duel:rehearsal -- --reset              remove everything this script created
//
// Refuses to run against Upstash / Vercel KV unless --allow-kv: it would put a fake season on the public site.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const opt = (f: string) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);

// load .env (no dependency): KEY=value, "# comments" ignored
const envFile = path.resolve(opt("--env") ?? ".env");
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/\s+#.*$/, "").replace(/^["']|["']$/g, "");
  }
}
const kv = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "").trim();
if (kv && !flag("--allow-kv")) {
  console.error("✖ KV / Upstash is configured: this would seed a fake season on the shared store. Unset it for local tests, or pass --allow-kv.");
  process.exit(1);
}
if (process.env.NODE_ENV === "production") {
  console.error("✖ NODE_ENV=production: the rehearsal is for local development only.");
  process.exit(1);
}

const { get, set, del, sadd } = await import("../lib/server/store");
const { ensureUser, saveUser } = await import("../lib/server/users");
const { summarizeDuel } = await import("../core/duel");
const { weekId } = await import("../core/rug-hunter");
type DuelSeason = import("../core/duel").DuelSeason;
type DuelPick = import("../core/duel").DuelPick;

const ID = "test";
const judges = `${process.env.CHALLENGE_JUDGES ?? ""},${process.env.ARENA_JUDGES ?? ""}`.split(",").map((s) => s.trim()).filter(Boolean);
const wallet = (opt("--wallet") ?? judges[0] ?? "").trim();
const seasons = (await get<DuelSeason[]>("duel:seasons")) ?? [];

if (flag("--reset")) {
  const meta = await get<{ wallet: string; fakeTelegram: boolean }>("duel:rehearsal");
  await set("duel:seasons", seasons.filter((s) => s.id !== ID));
  for (const k of ["duel:board:test", "duel:model:test", "duel:players:test", "prize:claim:rug-duel:test:human-1", "duel:rehearsal"]) await del(k);
  if (meta) {
    await del(`duel:picks:test:h:${meta.wallet}`);
    if (meta.fakeTelegram) {
      const u = await ensureUser(meta.wallet);
      if (u.telegram?.chatId === 0) delete u.telegram;
      await saveUser(u);
    }
  }
  const wk = (await get<string[]>("duel:rehearsal:weeks")) ?? [];
  for (const w of wk) await del(`duel:wk:test:${w}`);
  await del("duel:rehearsal:weeks");
  console.log("✔ Rehearsal data removed (season TEST, its calls, board, prize claim). Email verification on your wallet is kept.");
  process.exit(0);
}

if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) {
  console.error("✖ No winner wallet: set CHALLENGE_JUDGES in .env or pass --wallet <Solana address>.");
  process.exit(1);
}
if (seasons.some((s) => s.id === ID)) {
  console.error("✖ Season TEST already exists. Run with --reset first to start over.");
  process.exit(1);
}

// a finished season: ended yesterday, every call already scored → results are final
const D = 864e5;
const now = Date.now();
const start = now - 15 * D;
const end = now - 1 * D;
const season: DuelSeason = {
  id: ID,
  n: 0,
  name: "TEST · thử nhận giải",
  start,
  end,
  rules: { maxPicksPerWeek: 20, minSettled: 1, paidCheckTier: "mainnet", minLiqUsd: 2000 },
  prizes: [{ id: "human-1", side: "human", rank: 1, reward: "test" }],
  createdBy: "rehearsal",
  createdAt: now,
  updatedAt: now,
};
const mint = (i: number) => `RehearsaLTest${i}${"1".repeat(44 - 14)}`.slice(0, 44);
const at = start + 2 * D;
const picks: DuelPick[] = [
  { network: "solana", address: mint(1), symbol: "TEST1", call: "RUG", conf: "high", verdict: "SAFE", liq0: 5000, seenAt: at - 3600_000, at, result: { rugged: true, drop: 0.97, pts: 6, correct: true, beat: true, at: at + 7 * D } },
  { network: "solana", address: mint(2), symbol: "TEST2", call: "LIVE", conf: "mid", verdict: "SAFE", liq0: 8000, seenAt: at - 3600_000, at: at + 3600_000, result: { rugged: false, drop: 0.1, pts: 2, correct: true, beat: false, at: at + 7 * D } },
];
const player = `h:${wallet}`;
const name = `${wallet.slice(0, 4)}…${wallet.slice(-4)}`;
await set("duel:seasons", [...seasons, season].sort((a, b) => a.start - b.start));
await set(`duel:picks:${ID}:${player}`, picks);
await sadd(`duel:players:${ID}`, player);
await set(`duel:board:${ID}`, { [player]: summarizeDuel("human", name, picks) });
const w = weekId(at);
await set(`duel:wk:${ID}:${w}`, { [player]: summarizeDuel("human", name, picks) });
await set("duel:rehearsal:weeks", [w]);
const fakeTelegram = flag("--fake-telegram");
if (fakeTelegram) {
  const u = await ensureUser(wallet);
  if (!u.telegram) u.telegram = { chatId: 0, name: "rehearsal (not a real chat)", linkedAt: now };
  await saveUser(u);
}
await set("duel:rehearsal", { wallet, fakeTelegram, at: now });

const site = (process.env.LONGTAIL_API || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, "");
console.log(`✔ Season "TEST · thử nhận giải" seeded (ended, results final). Prize "test" (Humans #1) → ${name}
  Store: ${kv ? "KV" : "local file (.data/store.json)"} · Telegram bot: ${process.env.TELEGRAM_BOT_TOKEN ? "on" : "OFF"}${fakeTelegram ? " (marked linked for the test)" : ""} · Email: ${process.env.RESEND_API_KEY ? "Resend" : "dev mode (code shown on screen)"}

Next:
  1. npm run dev
  2. Open ${site}/challenges/rug-duel → pick "TEST · thử nhận giải" → sign in with Phantom (${name})
  3. Prizes box: "You won! Claim your prize" → link Telegram → verify email → Claim
  4. As judge (same wallet): Judges: prizes → Mark paid with any text, e.g. "rehearsal-tx"
  5. Clean up: npm run duel:rehearsal -- --reset`);
