/**
 * Builds a Keystone/CRE raw report: 109-byte metadata header + ABI payload, the format
 * KeystoneForwarder (and the MockKeystoneForwarder used by `cre workflow simulate`) expects.
 *
 *   version 1 | workflow_execution_id 32 | timestamp 4 | don_id 4 | don_config_version 4 |
 *   workflow_cid 32 | workflow_name 10 | workflow_owner 20 | report_id 2
 */
import { concat, keccak256, pad, toBytes, toHex, type Hex } from "viem";

export function buildRawReport(payload: Hex, workflowOwner: Hex, nowSec: number): { raw: Hex; executionId: Hex } {
  const random = crypto.getRandomValues(new Uint8Array(32));
  const executionId = keccak256(concat([toHex(random), toHex(nowSec, { size: 8 })]));
  const name = toHex(toBytes("longto").slice(0, 10), { size: 10 });
  const raw = concat([
    "0x01",
    executionId,
    toHex(nowSec, { size: 4 }),
    toHex(1, { size: 4 }),
    toHex(1, { size: 4 }),
    keccak256(toBytes("longto-oracle-workflow")),
    pad(name, { size: 10, dir: "right" }),
    pad(workflowOwner, { size: 20 }),
    "0x0001",
  ]);
  return { raw: concat([raw, payload]), executionId };
}
