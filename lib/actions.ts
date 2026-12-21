/**
 * Onchain actions shared by the Next.js UI (MetaMask wallet client) and the e2e smoke test
 * (local Hardhat node). Each function sends real transactions through the given viem clients.
 */
import {
  BaseError,
  encodeFunctionData,
  ContractFunctionRevertedError,
  decodeEventLog,
  parseEther,
  type Account,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  type Transport,
  type WalletClient,
} from "viem";
import { AIRDROP_ABI, ARTIFACTS, FORWARDER_ABI, RELAY_ABI, GUARD_ABI, HONEYPOT_FLAG, ROUTER_ABI, VRF_CALLBACK_GAS, VRF_COORDINATOR_ABI } from "./chain";
import { buildRawReport } from "./cre-metadata";

export type Wallet = WalletClient<Transport, Chain, Account>;
export type Deployment = {
  LongToOracle: Address;
  RugGuard: Address;
  HybridSanityChecker: Address;
  FairAirdrop: Address;
  MockRouter: Address;
  /** reverts when the forwarder did not deliver, so wallet gas estimates are correct (added later; optional) */
  ReportRelay?: Address;
  forwarder: Address;
  ethUsdFeed: Address;
  vrfCoordinator: Address;
  vrfSubId?: string;
};
export type Step = (msg: string, hash?: Hex) => void;

async function deploy(w: Wallet, p: PublicClient, name: keyof typeof ARTIFACTS, args: unknown[], step: Step): Promise<Address> {
  const a = ARTIFACTS[name];
  step(`Deploying ${name}… confirm in your wallet`);
  const hash = await w.deployContract({ abi: a.abi as never, bytecode: a.bytecode, args: args as never });
  step(`${name}: waiting for confirmation…`, hash);
  const r = await p.waitForTransactionReceipt({ hash });
  if (!r.contractAddress) throw new Error(`${name} deployment failed`);
  step(`${name} deployed (${r.contractAddress.slice(0, 8)}…${r.contractAddress.slice(-4)})`, hash);
  return r.contractAddress;
}

export async function deployAll(
  w: Wallet,
  p: PublicClient,
  cfg: { forwarder: Address; ethUsdFeed: Address; vrfCoordinator: Address; vrfKeyHash: Hex; feedStalenessSec?: number },
  step: Step,
): Promise<Deployment> {
  const oracle = await deploy(w, p, "LongToOracle", [cfg.forwarder], step);
  const guard = await deploy(w, p, "RugGuard", [oracle, HONEYPOT_FLAG], step);
  const sanity = await deploy(w, p, "HybridSanityChecker", [oracle, cfg.ethUsdFeed, 300n, BigInt(cfg.feedStalenessSec ?? 86_400)], step);
  const airdrop = await deploy(w, p, "FairAirdrop", [cfg.vrfCoordinator, cfg.vrfKeyHash, 0n, true], step);
  const router = await deploy(w, p, "MockRouter", [], step);
  const relay = await deploy(w, p, "ReportRelay", [], step);
  return {
    LongToOracle: oracle,
    RugGuard: guard,
    HybridSanityChecker: sanity,
    FairAirdrop: airdrop,
    MockRouter: router,
    ReportRelay: relay,
    forwarder: cfg.forwarder,
    ethUsdFeed: cfg.ethUsdFeed,
    vrfCoordinator: cfg.vrfCoordinator,
  };
}

/** Creates a VRF v2.5 subscription, funds it with native ETH, adds FairAirdrop as consumer, wires the config. */
export async function setupVrf(
  w: Wallet,
  p: PublicClient,
  d: Deployment,
  keyHash: Hex,
  fundEth: string,
  step: Step,
  existingSubId?: bigint,
): Promise<bigint> {
  if (existingSubId) {
    step("Reusing your VRF subscription: adding the new FairAirdrop as consumer… confirm in your wallet");
    const a = await w.writeContract({ address: d.vrfCoordinator, abi: VRF_COORDINATOR_ABI, functionName: "addConsumer", args: [existingSubId, d.FairAirdrop] });
    await p.waitForTransactionReceipt({ hash: a });
    step("Consumer added", a);
    const b = await w.writeContract({ address: d.FairAirdrop, abi: AIRDROP_ABI, functionName: "setVrfConfig", args: [keyHash, existingSubId, VRF_CALLBACK_GAS, 3, true] });
    await p.waitForTransactionReceipt({ hash: b });
    step("FairAirdrop wired to the subscription", b);
    return existingSubId;
  }
  step("Creating VRF subscription… confirm in your wallet");
  const h1 = await w.writeContract({ address: d.vrfCoordinator, abi: VRF_COORDINATOR_ABI, functionName: "createSubscription" });
  const r1 = await p.waitForTransactionReceipt({ hash: h1 });
  let subId: bigint | undefined;
  for (const log of r1.logs) {
    try {
      const ev = decodeEventLog({ abi: VRF_COORDINATOR_ABI, data: log.data, topics: log.topics });
      if (ev.eventName === "SubscriptionCreated") subId = ev.args.subId;
    } catch {
      /* other events */
    }
  }
  if (subId === undefined) throw new Error("SubscriptionCreated event not found");
  const sid = subId.toString();
  step(`Subscription ${sid.slice(0, 6)}…${sid.slice(-4)} created`, h1);

  step(`Funding subscription with ${fundEth} ETH…`);
  const h2 = await w.writeContract({ address: d.vrfCoordinator, abi: VRF_COORDINATOR_ABI, functionName: "fundSubscriptionWithNative", args: [subId], value: parseEther(fundEth) });
  await p.waitForTransactionReceipt({ hash: h2 });
  step("Subscription funded", h2);

  step("Adding FairAirdrop as VRF consumer…");
  const h3 = await w.writeContract({ address: d.vrfCoordinator, abi: VRF_COORDINATOR_ABI, functionName: "addConsumer", args: [subId, d.FairAirdrop] });
  await p.waitForTransactionReceipt({ hash: h3 });
  step("Consumer added", h3);

  step("Writing VRF config into FairAirdrop…");
  const h4 = await w.writeContract({ address: d.FairAirdrop, abi: AIRDROP_ABI, functionName: "setVrfConfig", args: [keyHash, subId, VRF_CALLBACK_GAS, 3, true] });
  await p.waitForTransactionReceipt({ hash: h4 });
  step("FairAirdrop wired to the subscription", h4);
  return subId;
}

/**
 * #1 — deliver a CRE-format report through the (Mock)KeystoneForwarder, exactly like `cre workflow simulate --broadcast`.
 * Goes through ReportRelay, which reverts if the oracle did not accept the report, so wallet gas estimation is reliable
 * (smart-account wallets re-estimate gas themselves and ignore the dapp's gas limit).
 */
export async function pushReport(w: Wallet, p: PublicClient, d: Deployment, payload: Hex, step: Step, onDeployment?: (d: Deployment) => void) {
  let dep = d;
  if (!dep.ReportRelay) {
    const relay = await deploy(w, p, "ReportRelay", [], step);
    dep = { ...dep, ReportRelay: relay };
    onDeployment?.(dep);
  }
  const now = Math.floor(Date.now() / 1000);
  const { raw, executionId } = buildRawReport(payload, w.account.address, now);
  const args = [dep.forwarder, dep.LongToOracle, raw, `0x${"00".repeat(96)}`] as const;

  // Simulate first: a failing report shows its reason here instead of costing gas.
  let gas: bigint | undefined;
  try {
    const est = await p.estimateGas({ account: w.account, to: dep.ReportRelay!, data: encodeFunctionData({ abi: RELAY_ABI, functionName: "relay", args }) });
    gas = (est * 13n) / 10n;
  } catch (e) {
    let reason = revertReason(e);
    try {
      await p.simulateContract({ account: w.account, address: dep.ReportRelay!, abi: RELAY_ABI, functionName: "relay", args });
    } catch (e2) {
      reason = revertReason(e2);
    }
    throw new Error(`The oracle would reject this report: ${reason}`);
  }
  step(`Sending report through the Chainlink forwarder (~${(Number(gas) / 1e6).toFixed(2)}M gas)… confirm in your wallet`);
  const hash = await w.writeContract({ address: dep.ReportRelay!, abi: RELAY_ABI, functionName: "relay", args, gas });
  step("Report sent: waiting for confirmation…", hash);
  const r = await p.waitForTransactionReceipt({ hash });
  let processed: boolean | null = null;
  for (const log of r.logs) {
    try {
      const ev = decodeEventLog({ abi: FORWARDER_ABI, data: log.data, topics: log.topics });
      if (ev.eventName === "ReportProcessed") processed = ev.args.result;
    } catch {
      /* oracle events */
    }
  }
  if (r.status !== "success" || processed === false)
    throw new Error(`The report was not delivered (status=${r.status}, gas used ${r.gasUsed}). Try again with fewer tokens.`);
  step(`LongToOracle updated (execution ${executionId.slice(0, 10)}…)`, hash);
  return hash;
}

export function revertReason(e: unknown): string {
  if (e instanceof BaseError) {
    const rev = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    if (rev?.data?.errorName) return `${rev.data.errorName}(${(rev.data.args ?? []).map(String).join(", ")})`;
    return e.shortMessage;
  }
  return (e as Error).message;
}

/** #3 — swap through RugGuard. Simulates first so a blocked trade shows the exact revert reason without spending gas. */
export async function guardedSwap(w: Wallet, p: PublicClient, d: Deployment, token: Address, step: Step) {
  const data = (await import("viem")).encodeFunctionData({ abi: ROUTER_ABI, functionName: "swap", args: [token, 1000n] });
  step("Simulating RugGuard.guardedCall()…");
  try {
    await p.simulateContract({ account: w.account, address: d.RugGuard, abi: GUARD_ABI, functionName: "guardedCall", args: [token, d.MockRouter, data] });
  } catch (e) {
    const reason = revertReason(e);
    step(`⛔ Blocked onchain: ${reason}`);
    return { blocked: true as const, reason };
  }
  step("Guard passed. Sending the swap… confirm in your wallet");
  const hash = await w.writeContract({ address: d.RugGuard, abi: GUARD_ABI, functionName: "guardedCall", args: [token, d.MockRouter, data] });
  await p.waitForTransactionReceipt({ hash });
  step("✅ Swap executed through RugGuard", hash);
  return { blocked: false as const, hash };
}

/** #8 — commit the CoinGecko-derived eligible list, then request Chainlink VRF. */
export async function createAndDraw(w: Wallet, p: PublicClient, d: Deployment, datasetHash: Hex, eligible: Address[], winners: number, step: Step) {
  // Older deployments used a 1M callback gas limit, which is too low on Sepolia today. Raise it once if needed.
  const [cbGas, kh, sub, owner, fee] = await Promise.all([
    p.readContract({ address: d.FairAirdrop, abi: AIRDROP_ABI, functionName: "callbackGasLimit" }),
    p.readContract({ address: d.FairAirdrop, abi: AIRDROP_ABI, functionName: "keyHash" }),
    p.readContract({ address: d.FairAirdrop, abi: AIRDROP_ABI, functionName: "subscriptionId" }),
    p.readContract({ address: d.FairAirdrop, abi: AIRDROP_ABI, functionName: "owner" }),
    p.readContract({ address: d.FairAirdrop, abi: AIRDROP_ABI, functionName: "drawFee" }).catch(() => 0n),
  ]);
  if (cbGas < VRF_CALLBACK_GAS && owner.toLowerCase() === w.account.address.toLowerCase()) {
    step("Raising the VRF callback gas limit to 2.5M (one-time)… confirm in your wallet");
    const h0 = await w.writeContract({ address: d.FairAirdrop, abi: AIRDROP_ABI, functionName: "setVrfConfig", args: [kh, sub, VRF_CALLBACK_GAS, 3, true] });
    await p.waitForTransactionReceipt({ hash: h0 });
    step("VRF callback gas limit raised", h0);
  }
  step("Creating airdrop round… confirm in your wallet");
  const h1 = await w.writeContract({ address: d.FairAirdrop, abi: AIRDROP_ABI, functionName: "createRound", args: [datasetHash, eligible, winners] });
  const r1 = await p.waitForTransactionReceipt({ hash: h1 });
  let roundId: bigint | undefined;
  for (const log of r1.logs) {
    try {
      const ev = decodeEventLog({ abi: AIRDROP_ABI, data: log.data, topics: log.topics });
      if (ev.eventName === "RoundCreated") roundId = ev.args.roundId;
    } catch {
      /* ignore */
    }
  }
  if (roundId === undefined) throw new Error("RoundCreated not found");
  step(`Round #${roundId} committed (dataset ${datasetHash.slice(0, 10)}…)`, h1);

  step(`Requesting Chainlink VRF randomness${fee ? ` (fee ${Number(fee) / 1e18} ETH goes to the VRF subscription)` : ""}… confirm in your wallet`);
  const h2 = await w.writeContract({ address: d.FairAirdrop, abi: AIRDROP_ABI, functionName: "requestDraw", args: [roundId], value: fee });
  await p.waitForTransactionReceipt({ hash: h2 });
  step("VRF requested — waiting for the Chainlink VRF callback (usually 1–3 min on Sepolia)", h2);
  return roundId;
}

export async function readRound(p: PublicClient, d: Deployment, roundId: bigint) {
  const [datasetHash, eligibleCount, numWinners, fulfilled, winners] = await p.readContract({
    address: d.FairAirdrop,
    abi: AIRDROP_ABI,
    functionName: "getRound",
    args: [roundId],
  });
  return { datasetHash, eligibleCount, numWinners, fulfilled, winners };
}
