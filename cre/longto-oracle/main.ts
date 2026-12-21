/** CRE WASM entrypoint for the "longto-oracle" workflow. Logic: ./workflow.ts */
import { Runner } from "@chainlink/cre-sdk";
import { type Config, configSchema, initWorkflow } from "./workflow";

export async function main() {
  const runner = await Runner.newRunner<Config>({ configSchema });
  await runner.run(initWorkflow);
}

main();
