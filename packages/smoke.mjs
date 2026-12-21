// Quick check before publishing: the MCP server starts and lists its tools; the SDK and plugin import.
import { spawn } from "node:child_process";
const sdk = await import("@longtokit/sdk");
const sak = await import("@longtokit/solana-agent-kit");
if (typeof sdk.createLongToKitClient !== "function" || typeof sak.createLongToKitPlugin !== "function") throw new Error("exports missing");
const p = spawn(process.execPath, ["mcp/dist/index.js"], { stdio: ["pipe", "pipe", "inherit"] });
let out = "";
p.stdout.on("data", (d) => (out += d));
const send = (o) => p.stdin.write(JSON.stringify(o) + "\n");
send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "1" } } });
send({ jsonrpc: "2.0", method: "notifications/initialized" });
send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
setTimeout(() => {
  p.kill();
  const line = out.split("\n").find((l) => l.includes('"id":2'));
  const tools = line ? JSON.parse(line).result.tools.map((t) => t.name) : [];
  console.log("MCP tools:", tools.join(", "));
  if (!tools.includes("check_token")) process.exit(1);
  console.log("smoke OK");
}, 4000);
