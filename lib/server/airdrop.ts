import "server-only";
import { encodeFunctionData, keccak256, toBytes, type Address } from "viem";
import { AIRDROP_ABI } from "../chain";
import { getEligible, getSnapshot } from "./data";

export async function airdropPlan(network: string, address: string, minUsd: number, winners: number) {
  const snap = await getSnapshot(network, address);
  const eligible = (await getEligible(network, address, minUsd)) as Address[];
  const dataset = { token: snap.address, pool: snap.topPoolAddress, rule: `buyers with >= $${minUsd} on top pool`, eligible };
  const datasetHash = keccak256(toBytes(JSON.stringify(dataset)));
  const n = Math.min(winners, eligible.length);
  return {
    symbol: snap.symbol,
    ...dataset,
    datasetHash,
    numWinners: n,
    createRoundCalldata: n > 0 ? encodeFunctionData({ abi: AIRDROP_ABI, functionName: "createRound", args: [datasetHash, eligible, n] }) : null,
  };
}
