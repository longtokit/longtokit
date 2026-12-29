// Copies the app's sources into the packages, so the npm code never drifts from the app.
// sdk/longtokit-client.ts → sdk/src, mcp/server.ts → mcp/src, integrations/solana-agent-kit → solana-agent-kit/src
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const copy = (from, to, swap = []) => {
  let s = readFileSync(new URL(from, import.meta.url), "utf8");
  for (const [a, b] of swap) s = s.replaceAll(a, b);
  mkdirSync(new URL(".", new URL(to, import.meta.url)), { recursive: true });
  writeFileSync(new URL(to, import.meta.url), s);
  console.log("synced", to);
};
copy("../sdk/longtokit-client.ts", "./sdk/src/index.ts");
copy("../sdk/arena-client.ts", "./sdk/src/arena-client.ts");
copy("../sdk/arena-client.ts", "./create-longtokit/src/arena.ts");
copy("../mcp/server.ts", "./mcp/src/index.ts", [['"../sdk/longtokit-client"', '"@longtokit/sdk"']]);
copy("../integrations/solana-agent-kit/index.ts", "./solana-agent-kit/src/index.ts", [['"../../sdk/longtokit-client"', '"@longtokit/sdk"']]);
