import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeAbiParameters } from "viem";
import { parseSnapshot, eligibleFromTrades } from "../core/coingecko-parse";
import { scoreRisk, RISK_FLAGS, decodeFlags } from "../core/risk";
import { sanityCheck } from "../core/sanity";
import { encodeReport, toOnchainUpdate, TOKEN_UPDATE_ABI, toFixed } from "../core/report";

const sample = JSON.parse(readFileSync(new URL("../fixtures/sample-data.json", import.meta.url), "utf8"));
const NOW = Math.floor(Date.parse("2026-12-14T09:00:00Z") / 1000);
const snap = (addr: string) => parseSnapshot("base", addr, sample[addr].token, sample[addr].info, NOW);
const GOOD = "0x00000000000000000000000000000000000a11ce";
const TRAP = "0x000000000000000000000000000000000000beef";
const PUMP = "0x0000000000000000000000000000000000000bad";

test("parses CoinGecko onchain responses", () => {
  const s = snap(GOOD);
  assert.equal(s.symbol, "GOODCAT");
  assert.equal(s.priceUsd, 0.0421);
  assert.equal(s.liquidityUsd, 1_250_000);
  assert.equal(s.top10HolderPct, 22.4);
  assert.equal(s.isHoneypot, "no");
  assert.ok(Math.abs(s.poolAgeHours - 24 * 210) < 0.01);
});

test("risk model: safe token vs honeypot", () => {
  assert.equal(scoreRisk(snap(GOOD)).verdict, "SAFE");
  const r = scoreRisk(snap(TRAP));
  assert.equal(r.verdict, "BLOCK");
  assert.equal(r.score, 100);
  assert.ok(r.flags & RISK_FLAGS.HONEYPOT && r.flags & RISK_FLAGS.NO_SELLS);
  assert.deepEqual(decodeFlags(r.flags), r.flagNames);
});

test("sanity check catches USD vs pool x Chainlink divergence", () => {
  const ok = snap(GOOD);
  assert.equal(sanityCheck(ok.priceUsd, ok.priceNative, 3000).ok, true);
  const bad = snap(PUMP);
  const res = sanityCheck(bad.priceUsd, bad.priceNative, 3000);
  assert.equal(res.ok, false);
  assert.ok(res.deviationBps > 3000);
});

test("report encodes to LongToOracle.TokenUpdate[]", () => {
  const s = snap(GOOD);
  const hex = encodeReport([toOnchainUpdate(s, scoreRisk(s))]);
  const [[u]] = decodeAbiParameters(TOKEN_UPDATE_ABI, hex);
  assert.equal(u.priceUsdE8, 4_210_000n);
  assert.equal(u.liquidityUsd, 1_250_000n);
  assert.equal(toFixed(0.0000001234, 18), 123_400_000_000n);
});

test("airdrop eligibility is deterministic and unique", () => {
  const a = eligibleFromTrades(sample[GOOD].trades, 100);
  const b = eligibleFromTrades(sample[GOOD].trades, 100);
  assert.deepEqual(a, b);
  assert.equal(new Set(a).size, a.length);
  assert.ok(a.length > 5);
});

// ---- live-shape fixtures (structure from CoinGecko onchain API docs) ----
const T = "0x1111111111111111111111111111111111111111";
const W = "0x4200000000000000000000000000000000000006";

test("parseSnapshot handles a token that is the QUOTE side of its top pool", () => {
  const tok = {
    data: { attributes: { symbol: "LTX", price_usd: "2.0", volume_usd: { h24: "1000" }, total_reserve_in_usd: "90000" } },
    included: [
      { id: "base_0xpool", type: "pool", attributes: { address: "0xpool", reserve_in_usd: "90000", base_token_price_native_currency: "1.0", quote_token_price_native_currency: "0.0005", pool_created_at: "2026-12-01T00:00:00Z", transactions: { h24: { buys: 5, sells: 7 } } },
        relationships: { base_token: { data: { id: `base_${W}` } }, quote_token: { data: { id: `base_${T}` } } } },
    ],
  };
  const s = parseSnapshot("base", T, tok, null, NOW);
  assert.equal(s.tokenIsBase, false);
  assert.equal(s.priceNative, 0.0005);
  assert.equal(s.isHoneypot, "unknown");
  assert.equal(s.holderCount, null);
});

test("eligibleFromTrades flips buy/sell when the token is the quote token, caps and ranks by volume", () => {
  const trades = { data: [
    { attributes: { kind: "sell", volume_in_usd: "500", tx_from_address: "0x" + "a".repeat(40) } },
    { attributes: { kind: "sell", volume_in_usd: "200", tx_from_address: "0x" + "b".repeat(40) } },
    { attributes: { kind: "buy", volume_in_usd: "900", tx_from_address: "0x" + "c".repeat(40) } },
  ] };
  assert.deepEqual(eligibleFromTrades(trades, 100, { tokenIsBase: false, max: 1 }), ["0x" + "a".repeat(40)]);
  assert.deepEqual(eligibleFromTrades(trades, 100, { tokenIsBase: true }), ["0x" + "c".repeat(40)]);
});

test("parseDiscoveredPools picks the long-tail side and skips majors", async () => {
  const { parseDiscoveredPools } = await import("../core/coingecko-parse");
  const res = {
    data: [
      { attributes: { address: "0xp1", name: "WETH / NEWT", reserve_in_usd: "12000", volume_usd: { h24: "50000" }, price_change_percentage: { h24: "120" }, pool_created_at: "2026-12-14T08:00:00Z" },
        relationships: { base_token: { data: { id: `base_${W}` } }, quote_token: { data: { id: `base_${T}` } } } },
      { attributes: { address: "0xp2", name: "WETH / USDC", reserve_in_usd: "9e6" },
        relationships: { base_token: { data: { id: `base_${W}` } }, quote_token: { data: { id: "base_0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" } } } },
    ],
    included: [
      { id: `base_${W}`, type: "token", attributes: { address: W, symbol: "WETH", name: "Wrapped Ether" } },
      { id: `base_${T}`, type: "token", attributes: { address: T, symbol: "NEWT", name: "Newt" } },
      { id: "base_0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", type: "token", attributes: { address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC" } },
    ],
  };
  const out = parseDiscoveredPools("base", res, NOW);
  assert.equal(out.length, 1);
  assert.equal(out[0].symbol, "NEWT");
  assert.equal(out[0].address, T);
  assert.equal(out[0].poolAgeHours, 1);
});

// ---- S0: multi-network addresses (Base / Solana) ----
import { guessNetwork, isTokenAddress, normAddr, parseTokenRef } from "../core/networks";
import { parseDiscoveredPools as parsePools } from "../core/coingecko-parse";

test("networks: EVM lowercased, Solana mints keep their case", () => {
  assert.equal(normAddr("base", "0xABCDEFabcdefABCDEFabcdefABCDEFabcdefABCD"), "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd");
  assert.equal(normAddr("solana", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"), "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");
  assert.ok(isTokenAddress("solana", "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm"));
  assert.ok(!isTokenAddress("solana", "0x940181a94a35a4569e4529a3cdfb74e38fd98631"));
  assert.ok(!isTokenAddress("solana", "O0Il" + "1".repeat(40)), "base58 has no 0 O I l");
  assert.equal(guessNetwork("0x940181a94a35a4569e4529a3cdfb74e38fd98631"), "base");
  assert.equal(guessNetwork("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"), "solana");
  assert.deepEqual(parseTokenRef("solana:DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"), { network: "solana", address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" });
  assert.equal(parseTokenRef("base:DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"), null);
});

test("discovery: Solana pools keep the mint, skip SOL/stables", () => {
  const MINT = "RuGpu1LxxVQ7mYEXAMPLE7nFaKeM1nt8qHy3w2ZcDsoL", SOL = "So11111111111111111111111111111111111111112";
  const res = {
    data: [{ attributes: { address: "pool1", name: "RUGPUP / SOL", reserve_in_usd: "9000", volume_usd: { h24: "1" }, price_change_percentage: { h24: "1" }, pool_created_at: new Date().toISOString() },
      relationships: { base_token: { data: { id: `solana_${SOL}` } }, quote_token: { data: { id: `solana_${MINT}` } } } }],
    included: [{ id: `solana_${SOL}`, type: "token", attributes: { address: SOL, symbol: "SOL" } }, { id: `solana_${MINT}`, type: "token", attributes: { address: MINT, symbol: "RUGPUP" } }],
  };
  const out = parsePools("solana", res, Math.floor(Date.now() / 1000));
  assert.equal(out.length, 1);
  assert.equal(out[0].address, MINT);
  assert.equal(out[0].symbol, "RUGPUP");
});

// ---- S1: Solana mint account facts + new flags ----
import { parseMintAccount, top10SharePct, TOKEN_2022_PROGRAM, SPL_TOKEN_PROGRAM } from "../core/solana-mint";

const splMint = (mintAuthority: string | null, freezeAuthority: string | null) => ({
  value: { owner: SPL_TOKEN_PROGRAM, data: { program: "spl-token", parsed: { type: "mint", info: { decimals: 6, supply: "1000000000", mintAuthority, freezeAuthority, isInitialized: true } } } },
});
const t22Mint = {
  value: {
    owner: TOKEN_2022_PROGRAM,
    data: {
      program: "spl-token-2022",
      parsed: {
        type: "mint",
        info: {
          decimals: 9, supply: "5000", mintAuthority: null, freezeAuthority: null,
          extensions: [
            { extension: "transferFeeConfig", state: { newerTransferFee: { transferFeeBasisPoints: 1000 }, olderTransferFee: { transferFeeBasisPoints: 200 } } },
            { extension: "permanentDelegate", state: { delegate: "Del3gate1111111111111111111111111111111111" } },
            { extension: "transferHook", state: { programId: null } },
            { extension: "defaultAccountState", state: { accountState: "frozen" } },
          ],
        },
      },
    },
  },
};

test("solana: parse SPL and Token-2022 mint accounts", () => {
  const a = parseMintAccount(splMint(null, "Fr33ze1111111111111111111111111111111111111"))!;
  assert.equal(a.program, "spl-token");
  assert.equal(a.mintAuthority, null);
  assert.ok(a.freezeAuthority);
  assert.deepEqual(a.extensions, []);
  const b = parseMintAccount(t22Mint)!;
  assert.equal(b.program, "spl-token-2022");
  assert.equal(b.transferFeeBps, 1000, "takes the higher of newer/older fee");
  assert.ok(b.permanentDelegate);
  assert.equal(b.transferHookProgram, null, "hook extension without a program is harmless");
  assert.equal(b.defaultFrozen, true);
  assert.equal(parseMintAccount({ value: { data: { parsed: { type: "account", info: {} } } } }), null, "token accounts are not mints");
  assert.equal(top10SharePct({ value: [{ amount: "300" }, { amount: "200" }] }, "1000"), 50);
});

test("solana risk: freeze authority = caution, permanent delegate / default frozen = hard block", () => {
  const base = parseSnapshot("solana", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    { data: { attributes: { symbol: "X", price_usd: "1" } }, included: [{ type: "pool", id: "solana_p", attributes: { address: "p", reserve_in_usd: "5000000", pool_created_at: "2020-01-01T00:00:00Z", transactions: { h24: { buys: 100, sells: 90 } } }, relationships: { base_token: { data: { id: "solana_DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" } } } }] },
    { data: { attributes: { holders: { count: 50000, distribution_percentage: { top_10: "20" } }, gt_score: 90, mint_authority: "no", freeze_authority: "Fr33ze1111111111111111111111111111111111111" } } },
    Math.floor(Date.now() / 1000));
  assert.equal(base.freezeAuthority, "yes", "an authority address means the authority is active");
  assert.equal(base.mintAuthority, "no");
  const r1 = scoreRisk(base);
  assert.deepEqual(r1.flagNames, ["FREEZE_AUTHORITY"]);
  assert.equal(r1.verdict, "CAUTION");
  const r2 = scoreRisk({ ...base, freezeAuthority: "no", token2022: { extensions: ["permanentDelegate"], transferFeeBps: null, permanentDelegate: true, transferHook: false, defaultFrozen: false } });
  assert.equal(r2.verdict, "BLOCK");
  const r3 = scoreRisk({ ...base, freezeAuthority: "no", token2022: { extensions: ["transferFeeConfig"], transferFeeBps: 100, permanentDelegate: false, transferHook: false, defaultFrozen: false } });
  assert.equal(r3.verdict, "SAFE", "a 1% fee is below the 5% threshold");
  const evm = scoreRisk({ ...base, network: "base", freezeAuthority: undefined });
  assert.ok(!evm.flagNames.includes("FREEZE_AUTHORITY"));
});

import { parseRugcheckSummary, parseJupiterToken, rugcheckBucket } from "../core/second-opinion";

test("second opinion: RugCheck + Jupiter parsing and flags", () => {
  const rc = parseRugcheckSummary({ score: 18001, score_normalised: 85, lpLockedPct: 0, risks: [{ name: "Low Liquidity", level: "warn", value: "$120" }, { name: "Mint Authority still enabled", level: "danger" }] })!;
  assert.equal(rc.scoreNormalised, 85);
  assert.equal(rc.dangerCount, 1);
  assert.equal(rc.risks[0].level, "danger", "danger first");
  assert.equal(rugcheckBucket(rc), "danger");
  assert.equal(rugcheckBucket(parseRugcheckSummary({ score_normalised: 5, risks: [] })!), "good");
  assert.equal(parseRugcheckSummary({ error: "not found" }), null);

  const mint = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
  const j = parseJupiterToken([{ id: "other" }, { id: mint, isVerified: true, organicScore: 97.4, organicScoreLabel: "high", audit: { mintAuthorityDisabled: true } }], mint)!;
  assert.equal(j.isVerified, true);
  assert.equal(j.isSus, false, "isSus absent means not flagged");
  assert.equal(parseJupiterToken([{ id: mint, audit: { isSus: true } }], mint)!.isSus, true);
  assert.equal(parseJupiterToken([], mint), null);

  const base = snap(GOOD);
  assert.equal(scoreRisk(base).verdict, "SAFE");
  const flagged = scoreRisk({ ...base, secondOpinion: { rugcheck: rc, jupiter: { ...j, isSus: true } } });
  assert.ok(flagged.flags & RISK_FLAGS.RUGCHECK_DANGER && flagged.flags & RISK_FLAGS.JUP_SUSPICIOUS);
  assert.notEqual(flagged.verdict, "SAFE");
  const mild = scoreRisk({ ...base, secondOpinion: { rugcheck: parseRugcheckSummary({ score_normalised: 40, risks: [] })!, jupiter: { ...j, isVerified: false } } });
  assert.equal(mild.verdict, "SAFE", "weak signals alone do not flip a SAFE token");
  assert.ok(mild.flags & RISK_FLAGS.NOT_VERIFIED_JUP);
});

// ---------------- Rug Hunter Weekly (core/rug-hunter.ts) ----------------
import { modelCall, rankBoard, scorePick, summarize, weekBounds, weekId, RH, type Pick } from "../core/rug-hunter";

test("rug hunter: scoring beats / undecided / agree / wrong", () => {
  assert.equal(modelCall("BLOCK"), "RUG");
  assert.equal(modelCall("SAFE"), "LIVE");
  assert.equal(modelCall("CAUTION"), null);
  assert.deepEqual(scorePick("RUG", "SAFE", true), { correct: true, beat: true, pts: RH.points.beat });
  assert.deepEqual(scorePick("LIVE", "BLOCK", false), { correct: true, beat: true, pts: RH.points.beat });
  assert.equal(scorePick("RUG", "CAUTION", true).pts, RH.points.undecided);
  assert.equal(scorePick("RUG", "BLOCK", true).pts, RH.points.agree);
  assert.equal(scorePick("LIVE", "SAFE", true).pts, RH.points.wrong);
  assert.equal(scorePick("RUG", "SAFE", false).beat, false);
});

test("rug hunter: ISO weeks in UTC", () => {
  assert.equal(weekId(Date.parse("2026-12-21T00:00:00Z")), "2026-W52"); // Monday
  assert.equal(weekId(Date.parse("2026-12-27T23:59:59Z")), "2026-W52"); // Sunday
  assert.equal(weekId(Date.parse("2026-12-28T00:00:00Z")), "2026-W53");
  assert.equal(weekId(Date.parse("2027-01-04T00:00:00Z")), "2027-W01");
  assert.equal(weekId(Date.parse("2025-12-29T12:00:00Z")), "2026-W01");
  const b = weekBounds(Date.parse("2026-12-23T15:00:00Z"));
  assert.equal(new Date(b.start).toISOString(), "2026-12-21T00:00:00.000Z");
  assert.equal(b.end - b.start, 7 * 864e5);
});

test("rug hunter: summary skips void and pending, board order", () => {
  const base = { network: "solana", symbol: "X", verdict: "SAFE", score: 10, liq0: 5000, seenAt: 0, at: 0 } as const;
  const picks: Pick[] = [
    { ...base, address: "a", call: "RUG", result: { rugged: true, drop: 0.95, at: 1, ...scorePick("RUG", "SAFE", true) } },
    { ...base, address: "b", call: "LIVE", result: { rugged: true, drop: 0.99, at: 1, ...scorePick("LIVE", "SAFE", true) } },
    { ...base, address: "c", call: "LIVE", result: { void: true, at: 1 } },
    { ...base, address: "d", call: "LIVE" },
  ];
  assert.deepEqual(summarize(picks), { pts: 6, picks: 4, settled: 2, correct: 1, beats: 1, pending: 1 });
  const s = (wallet: string, pts: number, beats: number) => ({ wallet, pts, beats, picks: 5, settled: 5, correct: 3, pending: 0 });
  assert.deepEqual(rankBoard([s("w1", 10, 0), s("w2", 10, 1), s("w3", 12, 0)]).map((r) => r.wallet), ["w3", "w2", "w1"]);
});

// ---------------- Agent Arena (core/arena.ts) ----------------
import { cleanTeam, cleanJudge, eventFrom, scoreTeams, seasonPhase, emptyStats, type Team } from "../core/arena";

test("arena: team form validation", () => {
  assert.deepEqual(cleanTeam({ name: "  Rug   Busters ", framework: "mcp", repo: "https://github.com/a/b" }), { name: "Rug Busters", framework: "mcp", repo: "https://github.com/a/b", demo: undefined, about: undefined });
  assert.throws(() => cleanTeam({ name: "ab" }), /3–32/);
  assert.throws(() => cleanTeam({ name: "ok team", framework: "langchain" }), /framework/);
  assert.throws(() => cleanTeam({ name: "ok team", repo: "http://x.y" }), /https/);
  assert.throws(() => cleanTeam({ name: "<script>" }), /letters/);
  assert.throws(() => cleanJudge({ completeness: 31, creativity: 1 }), /0–30/);
  assert.equal(cleanJudge({ completeness: "25", creativity: 12.34 }).creativity, 12.3);
});

test("arena: event from a settled paid response", () => {
  const M = "So1aNaMint1111111111111111111111111111111";
  assert.deepEqual(eventFrom(`https://x/api/mainnet/solana/risk/solana/${M}`, { token: M, risk: { verdict: "BLOCK" } }), { mint: M, verdict: "BLOCK", blocked: false });
  assert.deepEqual(eventFrom(`https://x/api/mainnet/solana/quote?outputMint=${M}&amount=1`, { allowed: false, verdict: "CAUTION" }), { mint: M, verdict: "CAUTION", blocked: true });
  assert.deepEqual(eventFrom(`https://x/api/solana/quote?outputMint=${M}&amount=1`, { allowed: true, verdict: "SAFE" }), { mint: M, verdict: "SAFE", blocked: false });
  assert.equal(eventFrom("https://x/api/risk/base/0xabc", null).mint, "0xabc");
});

test("arena: scoring is relative to the top team, judges add up to 50", () => {
  const team = (id: string, judge?: [number, number]): Team => ({ id, owner: "w", name: id, framework: "mcp", createdAt: 1, updatedAt: 1, judge: judge ? { completeness: judge[0], creativity: judge[1], by: "j", at: 1 } : undefined });
  const st = (u: number, b: number) => ({ ...emptyStats(), uniqueTokens: u, blocks: b });
  const r = scoreTeams([
    { team: team("a"), stats: st(100, 10) },
    { team: team("b", [28, 15]), stats: st(50, 2) },
    { team: team("c"), stats: st(0, 0) },
  ]);
  assert.deepEqual(r.map((x) => [x.team.id, x.auto, x.judge, x.total]), [["b", 19, 43, 62], ["a", 50, null, 50], ["c", 0, null, 0]]);
  assert.equal(scoreTeams([{ team: team("z"), stats: emptyStats() }])[0].total, 0);
  const s = { name: "S1", start: 100, end: 200 };
  assert.deepEqual([seasonPhase(s, 99), seasonPhase(s, 100), seasonPhase(s, 200)], ["upcoming", "live", "ended"]);
});

// ---------------- /stats: organic vs contest (core/contest.ts) ----------------
import { contestOf, minus } from "../core/contest";

test("stats: contest detection and organic = all − contest", () => {
  assert.equal(contestOf(new Headers({ "x-longtokit-client-id": "arena-abcde12345" })), "arena");
  assert.equal(contestOf(new Headers({ "x-longtokit-arena": "ARENA-abcde12345" })), "arena");
  assert.equal(contestOf(new Headers({ "x-longtokit-client-id": "3f1c-uuid" })), null);
  assert.equal(contestOf(new Headers({ "x-longtokit-contest": "rug-hunter" })), "rug-hunter");
  assert.equal(contestOf(new Headers({ "x-longtokit-contest": "something" })), null);
  assert.deepEqual(minus({ checks: 10, paid: 3, ublock: 2, src_arena: 5 }, { checks: 4, paid: 5, src_arena: 5 }), { checks: 6, paid: 0, ublock: 2 });
  assert.deepEqual(minus({ checks: 1 }, undefined), { checks: 1 });
});

// ---------------- Rug Duel (core/duel.ts) ----------------
import { confidenceFromP, scoreDuel, scoreModel, upsertSeason, deleteSeason, phaseOf, liveSeason, factions, rankDuel, summarizeDuel, type DuelSeason } from "../core/duel";

test("duel: confidence, scoring, model", () => {
  assert.deepEqual([0.5, 0.64, 0.65, 0.84, 0.85, 1].map(confidenceFromP), ["low", "low", "mid", "mid", "high", "high"]);
  assert.throws(() => confidenceFromP(0.3), /0.5 and 1/);
  assert.deepEqual(scoreDuel("RUG", "high", "SAFE", true), { correct: true, beat: true, pts: 6 });
  assert.deepEqual(scoreDuel("RUG", "mid", "BLOCK", true), { correct: true, beat: false, pts: 2 });
  assert.deepEqual(scoreDuel("LIVE", "high", "CAUTION", true), { correct: false, beat: false, pts: -6 });
  assert.equal(scoreDuel("LIVE", "low", "BLOCK", true).pts, -1);
  assert.deepEqual(scoreModel("BLOCK", true), { correct: true, beat: false, pts: 2 });
  assert.equal(scoreModel("SAFE", true)!.pts, -3);
  assert.equal(scoreModel("CAUTION", true), null);
});

test("duel: judges create Season 1, 2, 3 without overlap; live seasons freeze rules", () => {
  const D = 864e5;
  const now = Date.parse("2026-12-21T00:00:00Z");
  let all: DuelSeason[] = [];
  ({ all } = upsertSeason(all, { start: "2026-12-28", end: "2027-03-28", maxPicksPerWeek: 15 }, "J", now));
  ({ all } = upsertSeason(all, { name: "Mùa hè", start: "2027-04-01", end: "2027-07-01" }, "J", now));
  assert.deepEqual(all.map((s) => [s.id, s.name, s.rules.maxPicksPerWeek]), [["s1", "Season 1", 15], ["s2", "Mùa hè", 20]]);
  assert.throws(() => upsertSeason(all, { start: "2027-03-01", end: "2027-04-10" }, "J", now), /overlaps Season 1/);
  assert.throws(() => upsertSeason(all, { start: "2026-12-01", end: "2026-12-30" }, "J", now), /future/);
  assert.throws(() => upsertSeason(all, { start: "2027-08-01", end: "2027-08-01T12:00:00Z" }, "J", now), /1–366 days/);
  assert.throws(() => upsertSeason(all, { start: "2027-08-01", end: "2027-09-01", maxPicksPerWeek: 99 }, "J", now), /5–50/);
  const s3 = upsertSeason(all, { start: "2027-08-01", end: "2027-11-01" }, "J", now).season;
  assert.equal(s3.id, "s3");
  // during Season 1: rules frozen, end can move, cannot delete
  const mid = Date.parse("2027-01-10T00:00:00Z");
  assert.equal(liveSeason(all, mid)!.id, "s1");
  const e = upsertSeason(all, { id: "s1", name: "Season 1 · Khởi động", end: "2027-03-30", maxPicksPerWeek: 50, start: "2027-01-01" }, "J", mid).season;
  assert.deepEqual([e.name, e.rules.maxPicksPerWeek, new Date(e.start).toISOString().slice(0, 10), new Date(e.end).toISOString().slice(0, 10)], ["Season 1 · Khởi động", 15, "2026-12-28", "2027-03-30"]);
  assert.throws(() => deleteSeason(all, "s1", mid), /not started/);
  assert.equal(deleteSeason(all, "s2", mid).length, 1);
  assert.throws(() => upsertSeason(all, { id: "s1", end: "2027-05-01" }, "J", Date.parse("2027-04-01")), /ended/);
  assert.equal(phaseOf(all[0], now + 30 * D), "live");
});

test("duel: factions use averages; board puts qualified players first", () => {
  const pk = (pts: number, correct: boolean) => ({ network: "solana", address: String(Math.random()), symbol: "X", call: "RUG" as const, conf: "mid" as const, verdict: "SAFE", liq0: 1, seenAt: 0, at: 0, result: { rugged: true, drop: 1, pts, correct, beat: false, at: 1 } });
  const h1 = summarizeDuel("human", "h1", [pk(2, true), pk(2, true), pk(-3, false)]);
  const h2 = summarizeDuel("human", "h2", [pk(6, true)]);
  const a1 = summarizeDuel("agent", "a1", [pk(2, true), pk(2, true), pk(2, true), pk(2, true)]);
  const f = factions([h1, h2, a1], { pts: 1, n: 4, correct: 2 });
  assert.deepEqual(f.map((x) => [x.side, x.avg, x.accuracy]), [["human", 1.75, 75], ["agent", 2, 100], ["model", 0.25, 50]]);
  assert.deepEqual(rankDuel([h2, h1, a1], 3).map((r) => [r.name, r.qualified]), [["a1", true], ["h1", true], ["h2", false]]);
});

// ---------------- Prizes (core/prizes.ts) + Rug Duel weeks / paid tier ----------------
import { cleanPrizes, winners, claimBlockers, cleanEmail, maskEmail } from "../core/prizes";
import { seasonWeeks, canEditPrizes, DUEL_PAID_NETWORKS } from "../core/duel";

test("prizes: validation, winners by side, claim blockers, email", () => {
  const p = cleanPrizes([{ side: "human", rank: 1, reward: " 100   USDC " }, { side: "all", rank: 1, reward: "200 USDC" }, { side: "agent", rank: 2, reward: "50 USDC" }]);
  assert.deepEqual(p.map((x) => [x.id, x.reward]), [["agent-2", "50 USDC"], ["all-1", "200 USDC"], ["human-1", "100 USDC"]]);
  assert.throws(() => cleanPrizes([{ side: "all", rank: 1, reward: "a" }, { side: "all", rank: 1, reward: "b" }]), /duplicate/);
  assert.throws(() => cleanPrizes([{ side: "bots", rank: 1, reward: "a" }]), /side/);
  assert.throws(() => cleanPrizes([{ side: "all", rank: 0, reward: "a" }]), /rank/);
  const ranked = [
    { name: "A1", side: "agent" as const, qualified: true },
    { name: "H1", side: "human" as const, qualified: true },
    { name: "H2", side: "human" as const, qualified: false },
    { name: "A2", side: "agent" as const, qualified: true },
  ];
  const w = winners(p, ranked);
  assert.deepEqual([w["all-1"]?.name, w["human-1"]?.name, w["agent-2"]?.name], ["A1", "H1", "A2"]);
  assert.equal(winners(cleanPrizes([{ side: "human", rank: 2, reward: "x" }]), ranked)["human-2"], null, "unqualified players never win");
  assert.deepEqual(claimBlockers({ final: true, isWinner: true, claimed: false, identity: { telegram: true, email: true } }), []);
  assert.deepEqual(claimBlockers({ final: true, isWinner: true, claimed: false, identity: { telegram: true, email: false } }), ["email"]);
  assert.deepEqual(claimBlockers({ final: false, isWinner: true, claimed: false, identity: { telegram: false, email: false } }), ["not_final", "telegram", "email"]);
  assert.equal(cleanEmail(" Me@Example.COM "), "me@example.com");
  assert.throws(() => cleanEmail("me@localhost"), /valid email/);
  assert.equal(maskEmail("alice@example.com"), "al•••@example.com");
});

test("duel: season weeks, prize edit window, paid-check tier", () => {
  const s = { start: Date.parse("2026-12-30T00:00:00Z"), end: Date.parse("2027-01-20T00:00:00Z") };
  assert.deepEqual(seasonWeeks(s, Date.parse("2027-01-06T12:00:00Z")), ["2026-W53", "2027-W01"]);
  assert.deepEqual(seasonWeeks(s, Date.parse("2027-03-01T00:00:00Z")), ["2026-W53", "2027-W01", "2027-W02", "2027-W03"]);
  assert.deepEqual(seasonWeeks(s, Date.parse("2026-12-01T00:00:00Z")), []);
  assert.equal(canEditPrizes(s, Date.parse("2027-01-10")), true);
  assert.equal(canEditPrizes(s, Date.parse("2027-01-21")), false);
  const now = Date.parse("2026-12-21T00:00:00Z");
  // fixed for every season: real USDC on Solana mainnet or Base mainnet only (decided 21/12/2026)
  assert.equal(upsertSeason([], { start: "2027-01-01", end: "2027-02-01" }, "J", now).season.rules.paidCheckTier, "mainnet");
  const m = upsertSeason([], { start: "2027-01-01", end: "2027-02-01", paidCheckTier: "any" }, "J", now).season;
  assert.deepEqual([m.rules.paidCheckTier, m.prizes], ["mainnet", []]);
  assert.deepEqual([...DUEL_PAID_NETWORKS], ["solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp", "eip155:8453"]);
});

test("risk model: a fresh pool with thin liquidity is never SAFE", () => {
  const base = snap(GOOD);
  const fresh = { ...base, liquidityUsd: 8_000, poolAgeHours: 3 };
  const r = scoreRisk(fresh);
  assert.ok(r.flagNames.includes("NEW_POOL") && r.flagNames.includes("LOW_LIQUIDITY"));
  assert.equal(r.verdict, "CAUTION");
  // thin but old, or fresh but deep, keeps the normal score-based verdict
  assert.equal(scoreRisk({ ...base, liquidityUsd: 8_000 }).verdict === "BLOCK", false);
  assert.equal(scoreRisk({ ...base, poolAgeHours: 3 }).verdict, "SAFE");
});

test("launch health groups new pools by DEX and flags thin / one-way / dumped pools", async () => {
  const { parseLaunchPools, summarizeLaunches } = await import("../core/launch-health");
  const now = Date.parse("2026-12-21T10:00:00Z");
  const pool = (addr: string, dex: string, liq: number, buys: number, sells: number, h1: number, vol = 5000) => ({
    type: "pool",
    attributes: { address: addr, name: `T${addr} / SOL`, pool_created_at: "2026-12-21T09:00:00Z", reserve_in_usd: String(liq), volume_usd: { h24: String(vol) }, transactions: { h24: { buys, sells } }, price_change_percentage: { h1: String(h1), h24: "0" } },
    relationships: { dex: { data: { id: dex } }, base_token: { data: { id: `solana_M${addr}` } } },
  });
  const page = {
    data: [pool("a", "pump-fun", 4_000, 30, 0, 10), pool("b", "pump-fun", 25_000, 40, 12, -70), pool("c", "meteora", 80_000, 50, 30, 5), pool("c", "meteora", 1, 1, 1, 1)],
    included: [{ type: "token", id: "solana_Ma", attributes: { symbol: "AAA", address: "Ma" } }],
  };
  const pools = parseLaunchPools("solana", [page], now);
  assert.equal(pools.length, 3); // duplicate pool skipped
  const a = pools.find((p) => p.pool === "a")!;
  assert.ok(a.thin && a.oneWay && !a.healthy);
  assert.equal(a.baseSymbol, "AAA");
  assert.ok(pools.find((p) => p.pool === "b")!.dumped);
  assert.ok(pools.find((p) => p.pool === "c")!.healthy);
  const s = summarizeLaunches("solana", pools, now);
  assert.equal(s.groups[0].dex, "pump-fun");
  assert.equal(s.groups[0].pools, 2);
  assert.equal(s.overall.healthyPct, 33.3);
  assert.match(s.headline, /Of the last 3 new Solana pools/);
});

test("radar batches: 4-hour slots, 6 a day, 100 tokens mixed new and trending", async () => {
  const { slotId, slotStart, nextSlotAt, batchesPerDay, mixCandidates } = await import("../core/batch");
  const t = Date.parse("2026-12-21T09:41:00Z");
  assert.equal(slotId(t), "2026-12-21T08");
  assert.equal(new Date(slotStart(t)).toISOString(), "2026-12-21T08:00:00.000Z");
  assert.equal(new Date(nextSlotAt(t)).toISOString(), "2026-12-21T12:00:00.000Z");
  assert.equal(slotId(Date.parse("2026-12-21T23:59:59Z")), "2026-12-21T20");
  assert.equal(new Date(nextSlotAt(Date.parse("2026-12-21T23:00:00Z"))).toISOString(), "2026-12-22T00:00:00.000Z");
  assert.equal(batchesPerDay(), 6);
  const mk = (p: string, n: number) => Array.from({ length: n }, (_, i) => ({ address: `${p}${i}` }));
  const both = mixCandidates(mk("n", 150), mk("h", 60), 100);
  assert.equal(both.length, 100);
  assert.equal(both.filter((x) => x.kind === "new").length, 70);
  assert.equal(both.filter((x) => x.kind === "trending").length, 30);
  const shortHot = mixCandidates(mk("n", 150), mk("h", 10), 100);
  assert.equal(shortHot.length, 100);
  assert.equal(shortHot.filter((x) => x.kind === "trending").length, 10);
  const dup = mixCandidates([{ address: "a" }, { address: "b" }], [{ address: "a" }, { address: "c" }], 100);
  assert.deepEqual(dup.map((x) => x.address), ["a", "b", "c"]);
});

import { seatDecision, monthlySettlements, monthId, prevMonthId, priorityUntil, SEATS_DEFAULT, FREE_SETTLEMENTS } from "../core/seats";
test("rug duel seats: 8 teams at 20 calls/week stay under the 1,000 free settlements", () => {
  assert.equal(SEATS_DEFAULT, 8);
  assert.ok(monthlySettlements(SEATS_DEFAULT, 20) < FREE_SETTLEMENTS);
  assert.ok(monthlySettlements(12, 20) > FREE_SETTLEMENTS);
});
test("rug duel seats: first come, then waiting list, with priority for last month's list", () => {
  const mid = Date.parse("2026-12-15T10:00:00Z");
  const seven = ["a", "b", "c", "d", "e", "f", "g"];
  assert.equal(seatDecision({ team: "h", cap: 8, seated: seven, waitPrev: [], now: mid }), "granted");
  assert.equal(seatDecision({ team: "i", cap: 8, seated: [...seven, "h"], waitPrev: [], now: mid }), "waitlist");
  assert.equal(seatDecision({ team: "a", cap: 8, seated: [...seven, "h"], waitPrev: [], now: mid }), "seated");
  const jan1 = Date.parse("2027-01-01T05:00:00Z");
  assert.equal(monthId(jan1), "2027-01");
  assert.equal(prevMonthId(jan1), "2026-12");
  // 6 seated, 2 teams from December's waiting list still owed a seat: a newcomer waits, a waitlisted team gets in
  const six = seven.slice(0, 6);
  assert.equal(seatDecision({ team: "new", cap: 8, seated: six, waitPrev: ["w1", "w2"], now: jan1 }), "waitlist");
  assert.equal(seatDecision({ team: "w1", cap: 8, seated: six, waitPrev: ["w1", "w2"], now: jan1 }), "granted");
  // after 72h the hold ends
  assert.equal(seatDecision({ team: "new", cap: 8, seated: six, waitPrev: ["w1", "w2"], now: priorityUntil(jan1) + 1 }), "granted");
});

import { buildHall, gapToNext, xpOf } from "../core/leaderboard";
test("hall of hunters: XP adds up across games and badges follow the rules", () => {
  const line = (correct: number, settled: number, beats: number, picks: number) => ({ pts: 0, picks, settled, correct, beats, pending: picks - settled });
  const hall = buildHall([
    { game: "rh", id: "W1", side: "human", name: "W1", line: line(8, 10, 3, 12) },
    { game: "duel", id: "W1", side: "human", name: "W1", line: line(3, 4, 0, 8) },
    { game: "duel", id: "T1", side: "agent", name: "Bot", line: line(4, 5, 1, 20) },
    { game: "rh", id: "W2", side: "human", name: "W2", line: line(0, 0, 0, 0) },
  ]);
  assert.equal(hall.length, 2); // W2 made no call
  const w1 = hall[0];
  assert.equal(w1.id, "W1");
  assert.equal(w1.xp, xpOf({ correct: 11, beats: 3, picks: 20 }));
  assert.equal(w1.xp, 110 + 30 + 40);
  assert.deepEqual(w1.badges, ["sharpshooter", "model-breaker", "rug-sniper", "double-threat", "workhorse"]);
  assert.equal(hall[1].side, "agent");
  assert.ok(hall[1].badges.includes("sharpshooter") && hall[1].badges.includes("workhorse"));
  assert.equal(gapToNext(hall, 2), w1.xp - hall[1].xp + 1);
  assert.equal(gapToNext(hall, 1), null);
});

import { route as hostRoute, siteOf } from "../lib/hosts";
test("hosts: landing, app and api on one deployment", () => {
  const R = "longtokit.xyz";
  assert.equal(siteOf("longtokit.xyz", R), "landing");
  assert.equal(siteOf("app.longtokit.xyz:443", R), "app");
  assert.equal(siteOf("api.longtokit.xyz", R), "api");
  assert.equal(siteOf("www.longtokit.xyz", R), "www");
  assert.equal(siteOf("localhost:3000", R), "any");
  assert.equal(siteOf("longtokit.xyz", ""), "any");
  assert.deepEqual(hostRoute("landing", "/", "", R), { kind: "rewrite", path: "/landing" });
  assert.deepEqual(hostRoute("landing", "/radar", "?network=base", R), { kind: "redirect", url: "https://app.longtokit.xyz/radar?network=base", status: 308 });
  assert.deepEqual(hostRoute("landing", "/api/stats", "", R), { kind: "next" });
  assert.deepEqual(hostRoute("landing", "/skill.md", "", R), { kind: "next" });
  assert.deepEqual(hostRoute("www", "/x", "", R), { kind: "redirect", url: "https://longtokit.xyz/x", status: 308 });
  assert.deepEqual(hostRoute("app", "/", "", R), { kind: "next" });
  assert.deepEqual(hostRoute("app", "/landing", "", R), { kind: "redirect", url: "https://longtokit.xyz/", status: 308 });
  assert.deepEqual(hostRoute("api", "/", "", R), { kind: "rewrite", path: "/api" });
  assert.deepEqual(hostRoute("api", "/risk/solana/abc", "", R), { kind: "rewrite", path: "/api/risk/solana/abc" });
  assert.deepEqual(hostRoute("api", "/api/risk/solana/abc", "", R), { kind: "next" });
  assert.deepEqual(hostRoute("api", "/.well-known/agent.json", "", R), { kind: "next" });
  assert.deepEqual(hostRoute("any", "/radar", "", R), { kind: "next" });
});

test("hosts: docs.longtokit.xyz serves the pages under /docs", () => {
  const R = "longtokit.xyz";
  assert.equal(siteOf("docs.longtokit.xyz", R), "docs");
  assert.deepEqual(hostRoute("docs", "/", "", R), { kind: "rewrite", path: "/docs" });
  assert.deepEqual(hostRoute("docs", "/agent-arena", "", R), { kind: "rewrite", path: "/docs/agent-arena" });
  assert.deepEqual(hostRoute("docs", "/docs/mcp", "?x=1", R), { kind: "redirect", url: "https://docs.longtokit.xyz/mcp?x=1", status: 308 });
  assert.deepEqual(hostRoute("docs", "/_next/static/chunk.js", "", R), { kind: "next" });
  assert.deepEqual(hostRoute("docs", "/docs-assets/hero.svg", "", R), { kind: "next" });
  assert.deepEqual(hostRoute("docs", "/api/catalog", "", R), { kind: "redirect", url: "https://api.longtokit.xyz/api/catalog", status: 308 });
  assert.deepEqual(hostRoute("app", "/docs/sdk", "", R), { kind: "redirect", url: "https://docs.longtokit.xyz/sdk", status: 308 });
  assert.deepEqual(hostRoute("landing", "/docs", "", R), { kind: "redirect", url: "https://docs.longtokit.xyz/", status: 308 });
});

import { renderMarkdown } from "../lib/docs/markdown";
import { DOC_PAGES } from "../lib/docs/content.generated";
import { DOCS_FLAT, fileOf } from "../lib/docs/nav";
test("docs: every page renders, and every doc: link points at a page that exists", () => {
  const slugs = new Set(DOCS_FLAT.map((d) => d.slug));
  for (const d of DOCS_FLAT) assert.ok(DOC_PAGES[fileOf(d.slug)], `missing content/docs/${fileOf(d.slug)}.md`);
  for (const [name, p] of Object.entries(DOC_PAGES)) {
    const bad: string[] = [];
    const { html } = renderMarkdown(p.body, (href) => {
      if (href.startsWith("doc:")) {
        const s = href.slice(4).split("#")[0];
        if (!slugs.has(s === "welcome" ? "" : s)) bad.push(href);
      }
      return { href, external: false };
    });
    assert.deepEqual(bad, [], `${name}.md links to a page that does not exist`);
    assert.ok(html.length > 200, `${name}.md renders`);
  }
  const { html, toc } = renderMarkdown("## A `b` c\n\n| x | y |\n|---|---|\n| 1 | **2** |\n\n> [!TIP]\n> hi\n\n- one\n- two", (h) => ({ href: h, external: false }));
  assert.equal(toc[0].id, "a-b-c");
  assert.ok(html.includes("<table>") && html.includes("<strong>2</strong>") && html.includes("dk-callout-tip") && html.includes("<li>two</li>"));
});

// ---------------- CoinMarketCap (core/coinmarketcap-parse.ts) ----------------
import { cmcStatus, cmcTime, cmcTop10Pct, parseCmcDiscovered, parseCmcLaunches, parseCmcSnapshot } from "../core/coinmarketcap-parse";

test("coinmarketcap: token detail + security + holders become a snapshot", () => {
  const mint = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
  const now = 1_798_500_000;
  const tok = {
    sym: "BONK", addr: mint, p: "0.00002", liqUsd: "9000000", hld: "950000", ts: "1000",
    sts: [{ tp: "1h", vu: "1", nb: "1", ns: "1", pc: 0.1 }, { tp: "24h", vu: "2000000", nb: "500", ns: "450", pc: -5.23 }],
    pls: [{ addr: "small", liqUsd: "10", pubAt: String((now - 60) * 1000) }, { addr: "deep", liqUsd: "4000000", pubAt: String((now - 3600 * 1000) * 1000), bidx: 0, t0: { addr: mint } }],
  };
  const s = parseCmcSnapshot("solana", mint, tok, [{ solanaDisplay: { mintableStatus: "Non-mintable", freezableStatus: "Freezable" } }], [{ holdingRatioOfTop10: "0.31" }], now);
  assert.equal(s.liquidityUsd, 4_000_000, "deepest pool, not the sum");
  assert.equal(s.topPoolAddress, "deep");
  assert.equal(s.poolAgeHours, 1000);
  assert.deepEqual([s.buys24h, s.sells24h, s.priceChange24hPct, s.holderCount], [500, 450, -5.23, 950000]);
  assert.equal(s.top10HolderPct, 31);
  assert.deepEqual([s.mintAuthority, s.freezeAuthority, s.gtScore, s.tokenIsBase], ["no", "yes", null, true]);
  assert.deepEqual(scoreRisk(s).flagNames, ["FREEZE_AUTHORITY"]);
});

test("coinmarketcap: unknown answers stay unknown, units are resolved", () => {
  assert.deepEqual(["Safe", "Non-mintable", "Mintable", "Risk", "", "whatever"].map(cmcStatus), ["no", "no", "yes", "yes", "unknown", "unknown"]);
  assert.equal(cmcTime("1798500000000"), 1_798_500_000);
  assert.equal(cmcTime(1_798_500_000), 1_798_500_000);
  assert.equal(cmcTime(""), null);
  assert.equal(cmcTop10Pct([{ holdingRatioOfTop10: "0.8", totalBalanceOfTop10: "8" }], "1000"), 0.8, "already percent");
  assert.equal(cmcTop10Pct([{ holdingRatioOfTop10: "0.8", totalBalanceOfTop10: "800" }], "1000"), 80, "fraction");
  assert.equal(cmcTop10Pct(null, "1000"), null);
  const base = "0x940181a94a35a4569e4529a3cdfb74e38fd98631";
  const s = parseCmcSnapshot("base", base, { sym: "X", p: "1", pls: [{ addr: "p", liqUsd: "5" }] }, [{ securityItems: [{ code: "is_honeypot", isHit: true }] }], null, 1);
  assert.equal(s.isHoneypot, "yes");
  assert.equal(scoreRisk(s).verdict, "BLOCK");
});

test("coinmarketcap: lists skip majors, duplicates and bad addresses", () => {
  const a = "0x940181a94a35a4569e4529a3cdfb74e38fd98631";
  const res = { leaderboardList: [
    { addr: a.toUpperCase().replace("0X", "0x"), sym: "AERO", liqUsd: "5000", v24h: "10", pubAt: String(Date.now() - 7200_000), tsrc: "pump.fun", sts: [{ tp: "24h", nb: "20", ns: "0", pc: -60 }] },
    { addr: a, sym: "AERO" }, { addr: "0x4200000000000000000000000000000000000006", sym: "WETH" }, { addr: "bad", sym: "Z" },
  ] };
  const d = parseCmcDiscovered("base", res, Math.floor(Date.now() / 1000));
  assert.equal(d.length, 1);
  assert.equal(Math.round(d[0].poolAgeHours), 2);
  const l = parseCmcLaunches("base", [{ leaderboardList: res.leaderboardList.slice(0, 2) }], Date.now());
  assert.deepEqual([l.length, l[0].dex, l[0].oneWay, l[0].dumped, l[0].dead], [1, "pump-fun", true, true, true]);
});

// ---------------- Agent Arena from the terminal (sdk/arena-client.ts) ----------------
import { fromBase58, newWalletSecret, toBase58, walletFromSecret } from "../sdk/arena-client";
import { base58 as scure } from "@scure/base";

test("arena client: base58 and wallet match the libraries the server uses", () => {
  for (const b of [new Uint8Array([0, 0, 1, 2, 255]), new Uint8Array(32), new Uint8Array(64).fill(7)]) {
    assert.equal(toBase58(b), scure.encode(b));
    assert.deepEqual([...fromBase58(scure.encode(b))], [...b]);
  }
  const secret = newWalletSecret();
  const raw = scure.decode(secret);
  assert.equal(raw.length, 64);
  assert.equal(walletFromSecret(secret).address, scure.encode(raw.subarray(32)));
  assert.throws(() => walletFromSecret(scure.encode(new Uint8Array(64).fill(7))), /damaged/);
  assert.throws(() => walletFromSecret("hello"), /base58 64-byte/);
});
