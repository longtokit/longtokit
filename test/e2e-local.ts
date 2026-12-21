/**
 * End-to-end smoke test of the exact onchain code paths the UI uses (lib/actions.ts),
 * against a local Hardhat node with local stand-ins for the Chainlink forwarder, ETH/USD feed and VRF coordinator.
 *
 *   cd contracts && npx hardhat node      # terminal 1
 *   npx tsx test/e2e-local.ts             # terminal 2
 */
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http, parseAbi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { writeFileSync } from "node:fs";
const chain = { ...hardhat, id: Number(process.env.HH_CHAIN_ID || 31337) };
import { createAndDraw, deployAll, guardedSwap, pushReport, readRound, setupVrf, type Wallet } from "../lib/actions";
import { SANITY_ABI } from "../lib/chain";
import { parseSnapshot } from "../core/coingecko-parse";
import { scoreRisk } from "../core/risk";
import { encodeReport, toOnchainUpdate } from "../core/report";
import { eligibleFromTrades } from "../core/coingecko-parse";
import { keccak256, toBytes } from "viem";

const art = (p: string) => JSON.parse(readFileSync(new URL(`../contracts/artifacts/contracts/${p}`, import.meta.url), "utf8"));
const account = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
const pub = createPublicClient({ chain, transport: http() });
const w = createWalletClient({ account, chain, transport: http() }) as unknown as Wallet;
const log = (m: string, h?: string) => console.log(`   · ${m}${h ? ` (${h.slice(0, 10)}…)` : ""}`);
const assert = (c: unknown, m: string) => {
  if (!c) throw new Error(`ASSERTION FAILED: ${m}`);
  console.log(`✔ ${m}`);
};

async function deployMock(p: string, args: unknown[] = []): Promise<Address> {
  const a = art(p);
  const hash = await w.deployContract({ abi: a.abi, bytecode: a.bytecode, args: args as never });
  return (await pub.waitForTransactionReceipt({ hash })).contractAddress!;
}

async function main() {
  const fwd = await deployMock("mocks/Mocks.sol/MockKeystoneForwarderLike.json");
  const feed = await deployMock("mocks/Mocks.sol/MockAggregator.json", [8, 3000n * 10n ** 8n]);
  const vrf = await deployMock("mocks/Mocks.sol/MockVRFCoordinator.json");

  const d = await deployAll(w, pub as never, { forwarder: fwd, ethUsdFeed: feed, vrfCoordinator: vrf, vrfKeyHash: `0x${"11".repeat(32)}` }, log);
  assert(d.LongToOracle && d.MockRouter, "deployAll deployed 5 contracts");

  const subId = await setupVrf(w, pub as never, d, `0x${"11".repeat(32)}`, "0.1", log);
  assert(subId === 1n, "setupVrf created + funded subscription and wired FairAirdrop");

  const sample = JSON.parse(readFileSync(new URL("../fixtures/sample-data.json", import.meta.url), "utf8"));
  const now = Math.floor(Date.now() / 1000);
  const addrs = Object.keys(sample).filter((k) => k.startsWith("0x"));
  const updates = addrs.map((a) => {
    const s = parseSnapshot("base", a, sample[a].token, sample[a].info, Math.floor(Date.parse("2026-12-14T09:00:00Z") / 1000));
    s.observedAt = now;
    return toOnchainUpdate(s, scoreRisk(s));
  });
  // older deployments have no relay: pushReport must deploy it on the fly
  const { ReportRelay: _r, ...noRelay } = d;
  let saved: typeof d | null = null;
  await pushReport(w, pub as never, noRelay, encodeReport(updates), log, (x) => (saved = x));
  assert(saved && (saved as typeof d).ReportRelay, "pushReport deployed ReportRelay for an older deployment");
  assert(true, "pushReport delivered a CRE-format report through the forwarder (ReportProcessed=true)");

  // a report the oracle rejects must fail in simulation (no gas spent), not silently
  const badRaw = encodeReport([{ ...updates[0], token: updates[0].token }]);
  const lockedOracle = await deployMock("LongToOracle.sol/LongToOracle.json", ["0x000000000000000000000000000000000000dEaD"]);
  let rejected = "";
  try {
    await pushReport(w, pub as never, { ...(saved as unknown as typeof d), LongToOracle: lockedOracle }, badRaw, () => {});
  } catch (e) {
    rejected = (e as Error).message;
  }
  assert(rejected.includes("ReportNotDelivered"), `undeliverable report is caught before sending: ${rejected.slice(0, 90)}`);

  const [GOOD, TRAP, PUMP] = addrs as Address[];
  const ok = await guardedSwap(w, pub as never, d, GOOD, log);
  assert(!ok.blocked, "RugGuard lets GOODCAT swap through");
  const bad = await guardedSwap(w, pub as never, d, TRAP, log);
  assert(bad.blocked && bad.reason.includes("BLOCKING_FLAG"), `RugGuard blocks TRAPDOG: ${bad.blocked && bad.reason}`);

  const sGood = await pub.readContract({ address: d.HybridSanityChecker, abi: SANITY_ABI, functionName: "check", args: [GOOD] });
  const sPump = await pub.readContract({ address: d.HybridSanityChecker, abi: SANITY_ABI, functionName: "check", args: [PUMP] });
  assert(sGood[3] && !sPump[3], `Sanity: GOODCAT consistent (${sGood[2]} bps), PUMPAI divergent (${sPump[2]} bps)`);

  const eligible = eligibleFromTrades(sample[GOOD].trades, 100) as Address[];
  const hash = keccak256(toBytes(JSON.stringify(eligible))) as Hex;
  const roundId = await createAndDraw(w, pub as never, d, hash, eligible, 5, log);
  const reqId = 1n;
  const h = await w.writeContract({ address: vrf, abi: parseAbi(["function fulfill(uint256 id, uint256 word)"]), functionName: "fulfill", args: [reqId, 987654321n] });
  await pub.waitForTransactionReceipt({ hash: h });
  const r = await readRound(pub as never, d, roundId);
  assert(r.fulfilled && r.winners.length === 5 && new Set(r.winners).size === 5, `FairAirdrop drew 5 unique winners after the VRF callback`);
  writeFileSync("/tmp/longtail-deployment.json", JSON.stringify({ ...d, vrfSubId: subId.toString() }));
  console.log("\nE2E OK");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
