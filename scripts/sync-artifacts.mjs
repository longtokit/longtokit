// Copies ABI + bytecode from the Hardhat build into lib/artifacts.json so the UI can deploy via MetaMask.
// Run after `cd contracts && npx hardhat compile`.
import { readFileSync, writeFileSync } from "node:fs";
const names = {
  LongToOracle: "LongToOracle.sol/LongToOracle.json",
  RugGuard: "RugGuard.sol/RugGuard.json",
  HybridSanityChecker: "HybridSanityChecker.sol/HybridSanityChecker.json",
  FairAirdrop: "FairAirdrop.sol/FairAirdrop.json",
  MockRouter: "mocks/Mocks.sol/MockRouter.json",
  ReportRelay: "ReportRelay.sol/ReportRelay.json",
};
const out = {};
for (const [k, p] of Object.entries(names)) {
  const a = JSON.parse(readFileSync(new URL(`../contracts/artifacts/contracts/${p}`, import.meta.url)));
  out[k] = { abi: a.abi, bytecode: a.bytecode };
}
writeFileSync(new URL("../lib/artifacts.json", import.meta.url), JSON.stringify(out));
console.log("lib/artifacts.json updated:", Object.keys(out).join(", "));
