const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

// Must match core/risk.ts RISK_FLAGS
const FLAG = { HONEYPOT: 1 << 0, LOW_LIQUIDITY: 1 << 1, WHALE_CONCENTRATION: 1 << 2 };

const TUPLE =
  "tuple(address token,uint256 priceUsdE8,uint256 priceNativeE18,uint256 liquidityUsd,uint256 volume24hUsd,uint16 riskScore,uint32 riskFlags,uint64 observedAt)[]";

function encodeReport(updates) {
  return ethers.AbiCoder.defaultAbiCoder().encode([TUPLE], [updates]);
}

describe("LongToKit", function () {
  let owner, forwarder, agent, oracle, guard, router, feed, sanity;
  const GOOD = "0x00000000000000000000000000000000000000a1";
  const RUG = "0x00000000000000000000000000000000000000b2";

  beforeEach(async () => {
    [owner, forwarder, agent] = await ethers.getSigners();
    oracle = await (await ethers.getContractFactory("LongToOracle")).deploy(forwarder.address);
    guard = await (await ethers.getContractFactory("RugGuard")).deploy(await oracle.getAddress(), FLAG.HONEYPOT);
    router = await (await ethers.getContractFactory("MockRouter")).deploy();
    feed = await (await ethers.getContractFactory("MockAggregator")).deploy(8, 3000n * 10n ** 8n); // ETH = $3000
    sanity = await (await ethers.getContractFactory("HybridSanityChecker")).deploy(
      await oracle.getAddress(), await feed.getAddress(), 300, 3600
    );
  });

  async function push(updates) {
    return oracle.connect(forwarder).onReport("0x", encodeReport(updates));
  }

  async function now() {
    return BigInt(await time.latest());
  }

  describe("#1 LongToOracle (CRE receiver)", () => {
    it("accepts reports only from the Chainlink forwarder", async () => {
      await expect(oracle.connect(agent).onReport("0x", encodeReport([]))).to.be.revertedWithCustomError(oracle, "NotForwarder");
    });

    it("stores updates, exposes AggregatorV3-style read, ignores stale reports", async () => {
      const t = await now();
      await expect(push([[GOOD, 12345678n, 4115226337448n, 250000n, 90000n, 22, 0, t]])).to.emit(oracle, "TokenUpdated");
      const [, answer] = await oracle.latestRoundData(GOOD);
      expect(answer).to.equal(12345678n);
      // older observation must be ignored
      await push([[GOOD, 1n, 1n, 1n, 1n, 99, 0, t - 10n]]);
      expect((await oracle.latest(GOOD)).priceUsdE8).to.equal(12345678n);
      expect(await oracle.trackedCount()).to.equal(1n);
    });

    it("supports IReceiver interface id", async () => {
      // onReport(bytes,bytes) ^ supportsInterface(bytes4)
      expect(await oracle.supportsInterface("0x01ffc9a7")).to.equal(true);
    });
  });

  describe("#3 RugGuard", () => {
    it("lets a safe trade through and blocks honeypot / risky / stale tokens", async () => {
      const t = await now();
      await push([
        [GOOD, 50_000_000n, 1n, 300_000n, 120_000n, 25, 0, t],
        [RUG, 1_000n, 1n, 800_000n, 10_000n, 30, FLAG.HONEYPOT, t],
      ]);
      const data = router.interface.encodeFunctionData("swap", [GOOD, 100]);
      await expect(guard.connect(agent).guardedCall(GOOD, await router.getAddress(), data)).to.emit(guard, "TradeAllowed");

      const rugData = router.interface.encodeFunctionData("swap", [RUG, 100]);
      await expect(guard.connect(agent).guardedCall(RUG, await router.getAddress(), rugData))
        .to.be.revertedWithCustomError(guard, "TradeBlocked").withArgs(RUG, "BLOCKING_FLAG");

      const [ok, reason] = await guard.check("0x00000000000000000000000000000000000000c3");
      expect(ok).to.equal(false);
      expect(reason).to.equal("NO_DATA");

      await time.increase(3601);
      const [ok2, reason2] = await guard.check(GOOD);
      expect([ok2, reason2]).to.deep.equal([false, "STALE_DATA"]);
    });

    it("blocks high risk score and low liquidity", async () => {
      const t = await now();
      const A = "0x00000000000000000000000000000000000000d4";
      const B = "0x00000000000000000000000000000000000000e5";
      await push([
        [A, 1n, 1n, 1_000_000n, 1n, 85, 0, t],
        [B, 1n, 1n, 10_000n, 1n, 10, 0, t],
      ]);
      expect((await guard.check(A))[1]).to.equal("RISK_TOO_HIGH");
      expect((await guard.check(B))[1]).to.equal("LOW_LIQUIDITY");
    });
  });

  describe("#6 HybridSanityChecker (CoinGecko vs Chainlink ETH/USD)", () => {
    it("passes when both price paths agree", async () => {
      const t = await now();
      // token = $0.50 ; ETH = $3000 -> priceNative = 0.5/3000 ETH = 1.6667e-4 ETH
      const priceNative = (10n ** 18n * 5n) / 30000n;
      await push([[GOOD, 50_000_000n, priceNative, 300_000n, 1n, 10, 0, t]]);
      const [reported, implied, dev, ok] = await sanity.check(GOOD);
      expect(reported).to.equal(50_000_000n);
      expect(implied).to.be.closeTo(50_000_000n, 10n);
      expect(dev).to.be.lessThan(5n);
      expect(ok).to.equal(true);
      expect(await sanity.safePriceUsdE8(GOOD)).to.equal(50_000_000n);
    });

    it("flags manipulation when USD quote diverges from pool x Chainlink", async () => {
      const t = await now();
      const priceNative = (10n ** 18n * 5n) / 30000n; // implies $0.50
      await push([[GOOD, 80_000_000n, priceNative, 300_000n, 1n, 10, 0, t]]); // reports $0.80
      const [, , dev, ok] = await sanity.check(GOOD);
      expect(ok).to.equal(false);
      expect(dev).to.be.greaterThan(5000n);
      await expect(sanity.safePriceUsdE8(GOOD)).to.be.revertedWith(/PRICE_DEVIATION_BPS/);
    });

    it("reverts on a stale Chainlink feed", async () => {
      const t = await now();
      await push([[GOOD, 1n, 1n, 1n, 1n, 1, 0, t]]);
      await time.increase(4000);
      await expect(sanity.check(GOOD)).to.be.revertedWithCustomError(sanity, "StaleChainlinkFeed");
    });
  });

  describe("#8 FairAirdrop (VRF v2.5)", () => {
    it("draws unique winners from VRF randomness", async () => {
      const vrf = await (await ethers.getContractFactory("MockVRFCoordinator")).deploy();
      const drop = await (await ethers.getContractFactory("FairAirdrop")).deploy(
        await vrf.getAddress(), ethers.ZeroHash, 1, true
      );
      const eligible = Array.from({ length: 20 }, (_, i) => ethers.getAddress("0x" + (i + 1).toString(16).padStart(40, "0")));
      const dataset = ethers.keccak256(ethers.toUtf8Bytes("coingecko-snapshot"));
      // any community can run a round: created by a non-owner, who pays the VRF fee
      await drop.connect(agent).createRound(dataset, eligible, 5);
      expect(await drop.creatorOf(1)).to.equal(agent.address);
      const fee = await drop.drawFee();
      await expect(drop.connect(forwarder).requestDraw(1, { value: fee })).to.be.revertedWithCustomError(drop, "NotRoundCreator");
      await expect(drop.connect(agent).requestDraw(1, { value: 1n })).to.be.revertedWithCustomError(drop, "FeeTooLow");
      await expect(drop.connect(agent).requestDraw(1, { value: fee })).to.emit(drop, "DrawRequested");
      expect(await vrf.nativeBalance(1)).to.equal(fee);
      await expect(drop.connect(agent).requestDraw(1, { value: fee })).to.be.revertedWithCustomError(drop, "AlreadyRequested");
      await expect(vrf.fulfill(1, 123456789n)).to.emit(drop, "WinnersDrawn");
      const r = await drop.getRound(1);
      expect(r.fulfilled).to.equal(true);
      expect(r.winners.length).to.equal(5);
      expect(new Set(r.winners).size).to.equal(5);
      r.winners.forEach((w) => expect(eligible).to.include(w));
    });

    it("rejects randomness from anyone but the coordinator", async () => {
      const vrf = await (await ethers.getContractFactory("MockVRFCoordinator")).deploy();
      const drop = await (await ethers.getContractFactory("FairAirdrop")).deploy(await vrf.getAddress(), ethers.ZeroHash, 1, true);
      await expect(drop.connect(agent).rawFulfillRandomWords(1, [1])).to.be.revertedWithCustomError(drop, "OnlyCoordinatorCanFulfill");
    });
  });
});
