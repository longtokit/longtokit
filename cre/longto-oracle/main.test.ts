import { describe, expect } from "bun:test";
import { EvmMock, HttpActionsMock, newTestRuntime, test } from "@chainlink/cre-sdk/test";
import { getNetwork } from "@chainlink/cre-sdk";
import { decodeAbiParameters } from "viem";
import sample from "../../fixtures/sample-data.json";
import { TOKEN_UPDATE_ABI } from "../../core/report";
import { RISK_FLAGS } from "../../core/risk";
import { onCron } from "./workflow";

const GOOD = "0x00000000000000000000000000000000000a11ce";
const TRAP = "0x000000000000000000000000000000000000beef";
const ORACLE = "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0";

const config = {
  schedule: "0 */10 * * * *",
  coingeckoPlan: "demo" as const,
  chainSelectorName: "ethereum-testnet-sepolia",
  oracleAddress: ORACLE,
  gasLimit: "1500000",
  tokens: [
    { network: "base", address: GOOD },
    { network: "base", address: TRAP },
  ],
};

const b64 = (s: string) => Buffer.from(s).toString("base64");

describe("longto-oracle workflow", () => {
  test("fetches CoinGecko, scores risk, writes one report to LongToOracle", () => {
    const seenUrls: string[] = [];
    const http = HttpActionsMock.testInstance();
    http.sendRequest = (req) => {
      seenUrls.push(req.url);
      const addr = Object.keys(sample).find((k) => req.url.includes(k))!;
      // @ts-expect-error json index
      const body = req.url.includes("/info") ? sample[addr].info : sample[addr].token;
      return { statusCode: 200, body: b64(JSON.stringify(body)) };
    };

    const selector = getNetwork({ chainFamily: "evm", chainSelectorName: config.chainSelectorName, isTestnet: true })!.chainSelector.selector;
    const evm = EvmMock.testInstance(selector);
    let written: Uint8Array | undefined;
    let receiver = "";
    evm.writeReport = (req) => {
      written = req.report?.rawReport;
      receiver = Buffer.from(req.receiver).toString("hex");
      return { txStatus: "TX_STATUS_SUCCESS" } as never;
    };

    const secrets = new Map([["main", new Map([["COINGECKO_API_KEY", "CG-test"]])]]);
    const runtime = newTestRuntime(secrets, { timeProvider: () => Date.parse("2026-12-14T09:00:00Z") }, config);
    const out = onCron(runtime as never);

    expect(out).toBe("updated 2 tokens");
    expect(seenUrls.some((u) => u.includes("include=top_pools"))).toBe(true);
    expect(seenUrls.some((u) => u.endsWith("/info"))).toBe(true);
    expect(receiver.toLowerCase()).toBe(ORACLE.slice(2).toLowerCase());
    expect(written).toBeDefined();

    // rawReport = 109-byte metadata header + our ABI payload
    const payload = ("0x" + Buffer.from(written!.slice(109)).toString("hex")) as `0x${string}`;
    const [updates] = decodeAbiParameters(TOKEN_UPDATE_ABI, payload);
    const good = updates.find((u) => u.token.toLowerCase() === GOOD)!;
    const trap = updates.find((u) => u.token.toLowerCase() === TRAP)!;
    expect(good.priceUsdE8).toBe(4_210_000n);
    expect(good.riskScore).toBeLessThan(30);
    expect(trap.riskScore).toBe(100);
    expect(trap.riskFlags & RISK_FLAGS.HONEYPOT).toBe(RISK_FLAGS.HONEYPOT);
    const logs = (runtime as unknown as { getLogs(): string[] }).getLogs().join("\n");
    expect(logs).toContain("BLOCK");
  });
});
