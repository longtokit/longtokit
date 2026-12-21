// Rug Duel agent seats (monthly cap + waiting list). Rules live in core/seats.ts.
//
// Keys
//   duel:seats:{YYYY-MM}      set of team ids holding a seat that month
//   duel:waitset:{YYYY-MM}    set of team ids on that month's waiting list
//   duel:wait:{YYYY-MM}       list of JSON { id, name, at } in arrival order
import "server-only";
import { SEATS_DEFAULT, FREE_SETTLEMENTS, monthId, monthlySettlements, nextMonthStart, prevMonthId, priorityUntil, seatDecision, type SeatStatus } from "@/core/seats";
import { listAll, listPush, sadd, smembers, srem } from "./store";

const clean = (v?: string) => (v ?? "").replace(/\s+#.*$/, "").trim();
export const seatCap = () => {
  const n = Number(clean(process.env.DUEL_AGENT_SEATS));
  return Number.isFinite(n) && n >= 1 && n <= 1000 ? Math.floor(n) : SEATS_DEFAULT;
};
const seatsKey = (m: string) => `duel:seats:${m}`;
const waitSetKey = (m: string) => `duel:waitset:${m}`;
const waitKey = (m: string) => `duel:wait:${m}`;

type WaitEntry = { id: string; name: string; at: number };
async function waitlist(m: string): Promise<WaitEntry[]> {
  return (await listAll(waitKey(m))).map((s) => {
    try {
      return JSON.parse(s) as WaitEntry;
    } catch {
      return null;
    }
  }).filter((x): x is WaitEntry => !!x);
}

async function addToWaitlist(m: string, id: string, name: string, now: number) {
  if (await sadd(waitSetKey(m), id)) await listPush(waitKey(m), JSON.stringify({ id, name, at: now }));
}

/** Take a seat for this month if one is free; otherwise join the waiting list. */
export async function claimSeat(teamId: string, name: string, now = Date.now()): Promise<{ status: Exclude<SeatStatus, "none">; position: number | null }> {
  const m = monthId(now);
  const cap = seatCap();
  const [seated, waitPrev] = await Promise.all([smembers(seatsKey(m)), smembers(waitSetKey(prevMonthId(now)))]);
  const d = seatDecision({ team: teamId, cap, seated, waitPrev, now });
  if (d === "seated") return { status: "seated", position: null };
  if (d === "granted") {
    await sadd(seatsKey(m), teamId);
    // two teams racing for the last seat: whoever pushed the count over the cap steps back
    const after = await smembers(seatsKey(m));
    if (after.length <= cap) {
      await srem(waitSetKey(m), teamId).catch(() => undefined);
      return { status: "seated", position: null };
    }
    await srem(seatsKey(m), teamId);
  }
  await addToWaitlist(m, teamId, name, now);
  const wl = await waitlist(m);
  return { status: "waitlist", position: wl.findIndex((w) => w.id === teamId) + 1 || wl.length };
}

/** Public view of this month's seats; `teamId` adds the caller's own status. */
export async function seatView(teamId?: string | null, perWeek = 20, now = Date.now()) {
  const m = monthId(now);
  const cap = seatCap();
  const [seated, wl, waitPrev] = await Promise.all([smembers(seatsKey(m)), waitlist(m), smembers(waitSetKey(prevMonthId(now)))]);
  const pending = wl.filter((w) => !seated.includes(w.id));
  let mine: SeatStatus = "none";
  let position: number | null = null;
  if (teamId) {
    if (seated.includes(teamId)) mine = "seated";
    else {
      const i = pending.findIndex((w) => w.id === teamId);
      if (i >= 0) {
        mine = "waitlist";
        position = i + 1;
      }
    }
  }
  return {
    month: m,
    cap,
    used: Math.min(seated.length, cap),
    left: Math.max(0, cap - seated.length),
    waitlist: pending.length,
    priorityTeams: now < priorityUntil(now) ? waitPrev.filter((t) => !seated.includes(t)).length : 0,
    priorityUntil: new Date(priorityUntil(now)).toISOString(),
    nextMonthAt: new Date(nextMonthStart(now)).toISOString(),
    freeSettlements: FREE_SETTLEMENTS,
    perWeek,
    maxSettlements: monthlySettlements(cap, perWeek),
    mine,
    position,
  };
}
