import { parseAbi } from "viem";
import { baseSepolia, sepolia } from "viem/chains";
import artifacts from "./artifacts.json";

/** Chainlink services on Ethereum Sepolia (docs.chain.link). */
export const SEPOLIA = {
  chain: sepolia,
  // MockKeystoneForwarder used by `cre workflow simulate --broadcast` (no DON signatures).
  creMockForwarder: "0x15fC6ae953E024d975e77382eEeC56A9101f9F88",
  ethUsdFeed: "0x694AA1769357215DE4FAC081bf1f309aDC325306",
  vrfCoordinator: "0x9DdfaCa8183c41ad55329BdeeD9F6A8d53168B1B",
  vrfKeyHash: "0x787d74caea10b2b357790d5b5247c2f63d1d91572a9846f780606e4d953677ae",
  explorer: "https://sepolia.etherscan.io",
} as const;

export const X402_CHAIN = baseSepolia; // x402 USDC payments

export const HONEYPOT_FLAG = 1;

export const ARTIFACTS = artifacts as unknown as Record<
  "LongToOracle" | "RugGuard" | "HybridSanityChecker" | "FairAirdrop" | "MockRouter" | "ReportRelay",
  { abi: readonly unknown[]; bytecode: `0x${string}` }
>;

export const ORACLE_ABI = parseAbi([
  "struct TokenUpdate { address token; uint256 priceUsdE8; uint256 priceNativeE18; uint256 liquidityUsd; uint256 volume24hUsd; uint16 riskScore; uint32 riskFlags; uint64 observedAt; }",
  "function latest(address token) view returns (TokenUpdate)",
  "function trackedCount() view returns (uint256)",
  "function trackedTokens(uint256) view returns (address)",
  "function forwarder() view returns (address)",
  "event TokenUpdated(address indexed token, uint256 priceUsdE8, uint16 riskScore, uint32 riskFlags, uint64 observedAt)",
]);

export const GUARD_ABI = parseAbi([
  "function check(address token) view returns (bool ok, string reason)",
  "function guardedCall(address token, address target, bytes data) payable returns (bytes)",
  "function maxRiskScore() view returns (uint16)",
  "function minLiquidityUsd() view returns (uint256)",
  "function maxStaleness() view returns (uint256)",
  "error TradeBlocked(address token, string reason)",
  "error CallFailed(bytes returnData)",
  "event TradeAllowed(address indexed agent, address indexed token, address target, uint16 riskScore)",
]);

export const SANITY_ABI = parseAbi([
  "function check(address token) view returns (uint256 reportedUsdE8, uint256 impliedUsdE8, uint256 deviationBps, bool ok)",
  "function maxDeviationBps() view returns (uint256)",
  "error StaleChainlinkFeed(uint256 updatedAt)",
]);

export const AIRDROP_ABI = parseAbi([
  "function createRound(bytes32 datasetHash, address[] eligible, uint32 numWinners) returns (uint256)",
  "function requestDraw(uint256 roundId) payable returns (uint256)",
  "function drawFee() view returns (uint256)",
  "function creatorOf(uint256 roundId) view returns (address)",
  "function owner() view returns (address)",
  "error NotRoundCreator()",
  "error FeeTooLow(uint256 required)",
  "error TooManyEligible()",
  "function getRound(uint256 roundId) view returns (bytes32 datasetHash, uint256 eligibleCount, uint32 numWinners, bool fulfilled, address[] winners)",
  "function roundCount() view returns (uint256)",
  "function subscriptionId() view returns (uint256)",
  "function setVrfConfig(bytes32 keyHash, uint256 subId, uint32 gasLimit, uint16 confirmations, bool native)",
  "function callbackGasLimit() view returns (uint32)",
  "function keyHash() view returns (bytes32)",
  "event RoundCreated(uint256 indexed roundId, bytes32 datasetHash, uint256 eligibleCount, uint32 numWinners)",
  "event DrawRequested(uint256 indexed roundId, uint256 requestId)",
  "event WinnersDrawn(uint256 indexed roundId, address[] winners, uint256 randomWord)",
]);

export const RELAY_ABI = parseAbi([
  "function relay(address forwarder, address receiver, bytes rawReport, bytes reportContext)",
  "error ReportNotDelivered(uint8 state, bool invalidReceiver)",
]);

export const RECEIVER_ABI = parseAbi(["function onReport(bytes metadata, bytes report)"]);

/** VRF v2.5 max callback gas on Sepolia; Sepolia now prices new storage slots much higher, so leave headroom. */
export const VRF_CALLBACK_GAS = 2_500_000;

export const ROUTER_ABI = parseAbi(["function swap(address token, uint256 amount) payable returns (uint256)"]);

export const VRF_COORDINATOR_ABI = parseAbi([
  "function createSubscription() returns (uint256 subId)",
  "function fundSubscriptionWithNative(uint256 subId) payable",
  "function addConsumer(uint256 subId, address consumer)",
  "function getSubscription(uint256 subId) view returns (uint96 balance, uint96 nativeBalance, uint64 reqCount, address owner, address[] consumers)",
  "event SubscriptionCreated(uint256 indexed subId, address owner)",
]);

export const FORWARDER_ABI = parseAbi([
  "function report(address receiver, bytes rawReport, bytes reportContext, bytes[] signatures)",
  "event ReportProcessed(address indexed receiver, bytes32 indexed workflowExecutionId, bytes2 indexed reportId, bool result)",
]);

export const FEED_ABI = parseAbi([
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
  "function decimals() view returns (uint8)",
]);

export const FAUCETS = {
  eth: "https://faucets.chain.link/sepolia",
  usdc: "https://faucet.circle.com",
};

export const txUrl = (hash: string) => `${SEPOLIA.explorer}/tx/${hash}`;
export const addrUrl = (a: string) => `${SEPOLIA.explorer}/address/${a}`;

/**
 * Deployments saved before the LongToKit rename use the key "LongtailOracle".
 * The contract ABI is unchanged, so an old address keeps working: just move it to the new key.
 */
export function normalizeDeployment<T>(d: T): T {
  if (!d || typeof d !== "object") return d;
  const o = d as Record<string, unknown>;
  if (o.LongtailOracle && !o.LongToOracle) {
    const { LongtailOracle, ...rest } = o;
    return { ...rest, LongToOracle: LongtailOracle } as T;
  }
  return d;
}
