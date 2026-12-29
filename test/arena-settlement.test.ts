// The Arena must record a settled payment even though the server sends (consumes) the response right away.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";

// file store in a temp folder: never touch a real database
for (const k of ["KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]) delete process.env[k];
process.env.LONGTOKIT_DATA_DIR = mkdtempSync(join(tmpdir(), "arena-test-"));

const DEVNET = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
const MINT = "CCX5pwRKGbpQHJacR4PkeAjqeMgypYAqgw6vuVo7kF1H";

test("arena: a settled quote is credited after the response body was sent", async () => {
  const { recordArenaSettlement } = await import("../lib/server/x402");
  const { saveTeam } = await import("../lib/server/arena");
  const { hgetall } = await import("../lib/server/store");
  const team = await saveTeam("OwnerWallet1", { name: "Test Team", framework: "sdk" });

  const req = new NextRequest(`https://api.example.com/api/solana/quote?outputMint=${MINT}&amount=1000000`, { headers: { "x-longtokit-client-id": team.id } });
  const res = Response.json({ allowed: false, verdict: "BLOCK" });
  recordArenaSettlement(req, res, DEVNET, "Payer1", 10_000);
  assert.deepEqual(await res.json(), { allowed: false, verdict: "BLOCK" }); // what Next does: read the body at once

  let stats: Record<string, number> = {};
  for (let i = 0; i < 100 && !stats.paid; i++) {
    await new Promise((r) => setTimeout(r, 20));
    stats = await hgetall(`arena:stat:testnet:${team.id}`);
  }
  assert.deepEqual({ ...stats }, { paid: 1, usdcMicro: 10_000, uniqueTokens: 1, blocks: 1, payers: 1 });
});
