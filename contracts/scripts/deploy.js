// Deploy LongToKit contracts.
//   Local:   npx hardhat run scripts/deploy.js
//   Sepolia: PRIVATE_KEY=0x... VRF_SUB_ID=... npx hardhat run scripts/deploy.js --network sepolia
const { ethers, network } = require("hardhat");
const fs = require("fs");
const path = require("path");

// Ethereum Sepolia — Chainlink addresses (docs.chain.link)
const SEPOLIA = {
  // MockKeystoneForwarder used by `cre workflow simulate --broadcast`.
  // Swap for the production KeystoneForwarder after deploying the workflow to the DON.
  creForwarder: "0x15fC6ae953E024d975e77382eEeC56A9101f9F88",
  ethUsdFeed: "0x694AA1769357215DE4FAC081bf1f309aDC325306",
  vrfCoordinator: "0x9DdfaCa8183c41ad55329BdeeD9F6A8d53168B1B",
  vrfKeyHash: "0x787d74caea10b2b357790d5b5247c2f63d1d91572a9846f780606e4d953677ae",
};
const HONEYPOT_FLAG = 1;

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log(`Network: ${network.name}  deployer: ${deployer.address}`);
  const live = network.name === "sepolia";

  let forwarder = process.env.CRE_FORWARDER || (live ? SEPOLIA.creForwarder : deployer.address);
  let feedAddr = live ? SEPOLIA.ethUsdFeed : null;
  let vrfAddr = live ? SEPOLIA.vrfCoordinator : null;

  if (!live) {
    const feed = await (await ethers.getContractFactory("MockAggregator")).deploy(8, 3000n * 10n ** 8n);
    feedAddr = await feed.getAddress();
    const vrf = await (await ethers.getContractFactory("MockVRFCoordinator")).deploy();
    vrfAddr = await vrf.getAddress();
  }

  const oracle = await (await ethers.getContractFactory("LongToOracle")).deploy(forwarder);
  await oracle.waitForDeployment();
  const guard = await (await ethers.getContractFactory("RugGuard")).deploy(await oracle.getAddress(), HONEYPOT_FLAG);
  await guard.waitForDeployment();
  const sanity = await (await ethers.getContractFactory("HybridSanityChecker")).deploy(
    await oracle.getAddress(), feedAddr, 300 /* 3% */, 3 * 3600
  );
  await sanity.waitForDeployment();
  const airdrop = await (await ethers.getContractFactory("FairAirdrop")).deploy(
    vrfAddr, live ? SEPOLIA.vrfKeyHash : ethers.ZeroHash, BigInt(process.env.VRF_SUB_ID || "1"), true
  );
  await airdrop.waitForDeployment();

  const out = {
    network: network.name,
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    LongToOracle: await oracle.getAddress(),
    RugGuard: await guard.getAddress(),
    HybridSanityChecker: await sanity.getAddress(),
    FairAirdrop: await airdrop.getAddress(),
    creForwarder: forwarder,
    ethUsdFeed: feedAddr,
    vrfCoordinator: vrfAddr,
  };
  console.table(out);
  const file = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  if (live) {
    console.log("\nNext steps:");
    console.log(` 1. Add FairAirdrop ${out.FairAirdrop} as a consumer on your VRF subscription (vrf.chain.link).`);
    console.log(` 2. Put LongToOracle ${out.LongToOracle} into cre/longto-oracle/config.staging.json`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
