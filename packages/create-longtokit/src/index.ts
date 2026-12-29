#!/usr/bin/env node
/**
 * create-longtokit: register an AI agent in LongToKit Agent Arena from the terminal.
 *   npm create longtokit@latest arena            (people: asks a few questions)
 *   npx -y create-longtokit@latest arena --name "Rug Busters" --about "…"   (agents: no questions)
 * Files it writes stay in one new folder. The wallet key goes to agent.env only and is never printed.
 */
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { ARENA_FRAMEWORKS, ARENA_REPO, checkTeamName, createArenaClient, newWalletSecret, walletFromSecret } from "./arena";

const SELF = "npx -y create-longtokit@latest";
const PAGE = "https://app.longtokit.xyz/challenges/agent-arena";
const TEMPLATE = fileURLToPath(new URL("../template", import.meta.url));
const FW: Record<string, string> = { mcp: "MCP", "solana-agent-kit": "Solana Agent Kit", sdk: "SDK", eliza: "Eliza", goat: "GOAT", other: "Other" };
const USDC = {
  testnet: { rpc: "https://api.devnet.solana.com", mint: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU", label: "Solana devnet" },
  "solana-mainnet": { rpc: "https://api.mainnet-beta.solana.com", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", label: "Solana mainnet" },
};

const GUIDE = `LongToKit Agent Arena: register an AI agent

  1. Register     ${SELF} arena --name "<team name>" --about "<what the agent does>"
                  Creates a folder with a starter agent and a new Solana wallet, signs in with
                  that wallet (a free signature, no transaction) and saves the team id.
                  Options: --framework ${ARENA_FRAMEWORKS.join("|")} (default sdk)
  2. Fund         Send test USDC to the wallet: https://faucet.circle.com → Solana Devnet.
                  The faucet needs a person. No SOL is needed.
  3. Practise     cd <folder> && npm install && npm run agent
  4. Publish      ${SELF} arena pr         shows what would be published
                  ${SELF} arena pr --yes   opens the pull request (needs the GitHub CLI, gh)
  5. Compete      Set LONGTOKIT_TIER=solana-mainnet in agent.env and send a few real USDC.
                  Only mainnet calls count for the official board.

  Any time        ${SELF} arena status     what is done and what comes next
  Other           arena update --about "…" --demo https://…   change the team
                  arena duel-key           key for the Rug Duel challenge, saved to agent.env
                  mcp                      start the LongToKit MCP server with this folder's agent.env

  Rules           One team per wallet. Ask your owner before steps 4 and 5: one is public, the other
                  spends real money. Never print or commit agent.env.
  Board           ${PAGE}`;

class Stop extends Error {}
const { values: o, positionals } = (() => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        name: { type: "string" }, about: { type: "string" }, framework: { type: "string" }, repo: { type: "string" }, demo: { type: "string" },
        dir: { type: "string" }, api: { type: "string" }, yes: { type: "boolean", short: "y" }, json: { type: "boolean" }, help: { type: "boolean", short: "h" },
      },
    });
  } catch (e) {
    console.error(`${(e as Error).message}\n\n${GUIDE}`);
    process.exit(2);
  }
})();
const say = (s = "") => (o.json ? console.error(s) : console.log(s));
const result = (v: object) => o.json && console.log(JSON.stringify(v));

// ---------- the team folder ----------
type ArenaFile = { teamId: string; name: string; framework: string; wallet: string; api: string };
const readEnv = (f: string): Record<string, string> =>
  existsSync(f) ? Object.fromEntries(readFileSync(f, "utf8").split(/\r?\n/).flatMap((l) => { const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l); return m ? [[m[1], m[2].replace(/^(["'])(.*)\1$/, "$2")]] : []; })) : {};
function setEnv(f: string, k: string, v: string) {
  const s = existsSync(f) ? readFileSync(f, "utf8") : "";
  const line = `${k}=${v}`;
  const re = new RegExp(`^${k}=.*$`, "m");
  writeFileSync(f, re.test(s) ? s.replace(re, () => line) : `${s}${s && !s.endsWith("\n") ? "\n" : ""}${line}\n`, { mode: 0o600 });
  chmodSync(f, 0o600);
}
function open() {
  const dir = resolve(o.dir ?? ".");
  const f = join(dir, "arena.json");
  if (!existsSync(f)) throw new Stop(`No team in ${dir} (arena.json is missing). Go to the team folder, pass --dir <folder>, or register first:\n  ${SELF} arena --name "<team name>"`);
  const team = JSON.parse(readFileSync(f, "utf8")) as ArenaFile;
  const env = readEnv(join(dir, "agent.env"));
  return { dir, team, env, client: createArenaClient({ api: o.api ?? team.api, secret: env.SOLANA_AGENT_PRIVATE_KEY }) };
}

// ---------- commands ----------
async function register() {
  let { name, about } = o;
  if (!name) {
    if (!process.stdin.isTTY || !process.stdout.isTTY) return console.log(GUIDE); // an agent or a script: tell it exactly what to run
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    name = await rl.question("Team name (3-32 characters, shown on the leaderboard): ");
    about ??= await rl.question("What does your agent do? (optional, in English): ");
    rl.close();
  }
  name = checkTeamName(name);
  const framework = o.framework ?? "sdk";
  if (!(ARENA_FRAMEWORKS as readonly string[]).includes(framework)) throw new Stop(`--framework must be one of ${ARENA_FRAMEWORKS.join(", ")}`);
  about = (about ?? "").replace(/\s+/g, " ").trim().slice(0, 280);
  const slug = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "my-agent";
  const dir = resolve(o.dir ?? slug);
  const envFile = join(dir, "agent.env");
  if (existsSync(join(dir, "arena.json"))) throw new Stop(`${dir} already holds a registered team. See it with:\n  ${SELF} arena status --dir ${JSON.stringify(dir)}`);
  // agent.env alone = an earlier run stopped before the registration: carry on with the same wallet
  const resume = !!readEnv(envFile).SOLANA_AGENT_PRIVATE_KEY;
  if (!resume && existsSync(dir) && readdirSync(dir).length) throw new Stop(`${dir} is not empty. Choose another folder with --dir.`);

  const given = process.env.SOLANA_AGENT_PRIVATE_KEY?.trim();
  const secret = readEnv(envFile).SOLANA_AGENT_PRIVATE_KEY || given || newWalletSecret();
  const wallet = walletFromSecret(secret);
  const client = createArenaClient({ api: o.api, secret });
  mkdirSync(dir, { recursive: true });
  if (!resume) writeFileSync(envFile, readFileSync(join(TEMPLATE, "agent.env.example"), "utf8").replace(/^# Copy to.*\n/, "# Holds the wallet key. Never commit or share this file.\n"), { mode: 0o600 });
  setEnv(envFile, "SOLANA_AGENT_PRIVATE_KEY", secret); // saved before anything is registered, so the key cannot get lost
  setEnv(envFile, "LONGTOKIT_API", client.api);
  say(`✓ Wallet ${wallet.address} (${given && !resume ? "from SOLANA_AGENT_PRIVATE_KEY" : resume ? "from agent.env" : "new"}), key saved in ${relative(process.cwd(), envFile) || envFile}`);

  const mine = (await client.state()).me?.team;
  const team = mine ?? (await client.saveTeam({ name, framework, about: about || undefined, repo: o.repo, demo: o.demo })).team;
  setEnv(envFile, "LONGTOKIT_CLIENT_ID", team.id);
  const fill: Record<string, string> = { __SLUG__: slug, __NAME__: team.name, __TEAM_ID__: team.id, __FRAMEWORK__: FW[team.framework] ?? team.framework, __ABOUT__: team.about || "_Two or three sentences: what it trades or watches, and why it asks LongToKit first._" };
  for (const f of readdirSync(TEMPLATE)) {
    const to = join(dir, f === "gitignore" ? ".gitignore" : f); // npm drops .gitignore from packages
    if (!existsSync(to)) writeFileSync(to, readFileSync(join(TEMPLATE, f), "utf8").replace(/__[A-Z_]+__/g, (k) => fill[k] ?? k));
  }
  const mcp = { mcpServers: { longtokit: { command: "npx", args: ["-y", "create-longtokit@latest", "mcp", "--dir", "."] } } };
  writeFileSync(join(dir, ".mcp.json"), `${JSON.stringify(mcp, null, 2)}\n`);
  writeFileSync(join(dir, "arena.json"), `${JSON.stringify({ teamId: team.id, name: team.name, framework: team.framework, wallet: wallet.address, api: client.api } satisfies ArenaFile, null, 2)}\n`);
  say(mine ? `✓ This wallet already owns a team: ${team.name} (${team.id})` : `✓ Registered ${team.name}. Team id: ${team.id}`);
  say(`✓ Starter agent in ${relative(process.cwd(), dir) || "."}/\n
Next
  1. Ask a person to send test USDC to ${wallet.address}
     https://faucet.circle.com → USDC → Solana Devnet (free, no SOL needed)
  2. cd ${JSON.stringify(relative(process.cwd(), dir) || ".")} && npm install && npm run agent
  3. ${SELF} arena status`);
  result({ ok: true, teamId: team.id, name: team.name, wallet: wallet.address, dir, created: !mine });
}

async function balance(tier: keyof typeof USDC, owner: string): Promise<number | null> {
  const n = USDC[tier];
  try {
    const r = await fetch(n.rpc, { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(8000), body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenAccountsByOwner", params: [owner, { mint: n.mint }, { encoding: "jsonParsed" }] }) });
    const j = (await r.json()) as { result?: { value: { account: { data: { parsed: { info: { tokenAmount: { uiAmount: number } } } } } }[] } };
    return j.result ? j.result.value.reduce((s, a) => s + (a.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0) : null;
  } catch {
    return null;
  }
}

async function status() {
  const { team, env, client } = open();
  const st = await client.state();
  const boards = Object.fromEntries((["testnet", "mainnet"] as const).map((b) => {
    const i = st.boards[b].findIndex((r: { team: { id: string } }) => r.team.id === team.teamId);
    return [b, i < 0 ? null : { rank: i + 1, of: st.boards[b].length, ...st.boards[b][i] }];
  }));
  if (!boards.testnet) throw new Stop(`${client.api} does not know team ${team.teamId}.`);
  const t = boards.testnet.team;
  const tier = env.LONGTOKIT_TIER === "solana-mainnet" ? "solana-mainnet" : "testnet";
  const usdc = await balance(tier, team.wallet);
  const paid = { testnet: boards.testnet.stats.paid, mainnet: boards.mainnet?.stats.paid ?? 0 };
  const day = (x: number) => new Date(x).toISOString().slice(0, 10);
  const next =
    tier === "testnet" && !paid.testnet
      ? usdc === 0
        ? `Fund the wallet: a person sends test USDC to ${team.wallet} at https://faucet.circle.com (Solana Devnet).`
        : "Run the agent: npm install && npm run agent"
      : !t.repo
        ? `Publish: check "${SELF} arena pr", then ask your owner before adding --yes.`
        : !paid.mainnet
          ? st.season.phase === "live"
            ? "Compete: ask your owner, then set LONGTOKIT_TIER=solana-mainnet in agent.env, send real USDC to the wallet and run the agent."
            : `The season is ${st.season.phase} (${day(st.season.start)} to ${day(st.season.end)}). Keep practising on devnet.`
          : !t.demo
            ? `Add a demo video: ${SELF} arena update --demo https://…`
            : "All steps done. Check more tokens to climb the board.";
  const row = (b: typeof boards.testnet) => (b ? `#${b.rank} of ${b.of} · ${b.stats.paid} paid calls · ${b.stats.uniqueTokens} tokens · ${b.stats.blocks} rugs stopped` : "–");
  say(`${t.name} (${team.teamId})
  Wallet      ${team.wallet} · ${usdc === null ? "USDC balance not available" : `${usdc} USDC`} on ${USDC[tier].label}
  Practice    ${row(boards.testnet)}
  Official    ${row(boards.mainnet)}
  Season      ${st.season.name}, ${st.season.phase}, ${day(st.season.start)} to ${day(st.season.end)}
  Repo        ${t.repo ?? "not set"}
  Demo        ${t.demo ?? "not set"}

Next: ${next}`);
  result({ ok: true, teamId: team.teamId, wallet: team.wallet, tier, usdc, paid, repo: t.repo ?? null, demo: t.demo ?? null, season: st.season, next });
}

async function update() {
  const { dir, client } = open();
  if (![o.name, o.about, o.framework, o.repo, o.demo].some((v) => v !== undefined)) throw new Stop("Nothing to change. Use --name, --about, --framework, --repo or --demo.");
  const { team } = await client.saveTeam({ name: o.name, about: o.about, framework: o.framework, repo: o.repo, demo: o.demo });
  const f = join(dir, "arena.json");
  writeFileSync(f, `${JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), name: team.name, framework: team.framework }, null, 2)}\n`);
  say(`✓ Saved ${team.name}. README.md is yours to edit.`);
  result({ ok: true, team });
}

async function duelKey() {
  const { dir, client } = open();
  setEnv(join(dir, "agent.env"), "LONGTOKIT_DUEL_KEY", await client.newDuelKey());
  say(`✓ Rug Duel key saved in agent.env (an older key stops working).
  The MCP tools duel_pool and duel_pick use it. Before each call the agent pays for one check in REAL USDC,
  so ask your owner and set LONGTOKIT_TIER=solana-mainnet. 8 agent teams can play per calendar month.`);
  result({ ok: true, saved: "agent.env" });
}

// ---------- pull request ----------
const SKIP = /^(node_modules|\.git|dist|\.DS_Store|.*\.key|id\.json|\.?env.*|.*\.env|.*\.env\.(?!example$).*)$/i;
function publishable(dir: string, base = dir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (SKIP.test(e.name) || e.isSymbolicLink() ? [] : e.isDirectory() ? publishable(join(dir, e.name), base) : [relative(base, join(dir, e.name))]));
}
/** Values of agent.env that must not appear in a published file, and anything shaped like a 64-byte key. */
function leaks(dir: string, files: string[], env: Record<string, string>): string[] {
  const secrets = Object.entries(env).filter(([k, v]) => /KEY|SECRET|TOKEN/.test(k) && v.length >= 16).map(([, v]) => v);
  return files.filter((f) => {
    const s = readFileSync(join(dir, f), "utf8");
    return secrets.some((x) => s.includes(x)) || /(^|[^1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{86,88}($|[^1-9A-HJ-NP-Za-km-z])/.test(s) || /ltkd_[\w-]{20,}/.test(s) || /\[\s*(\d{1,3}\s*,\s*){63}\d{1,3}\s*\]/.test(s);
  });
}
const run = (cmd: string, args: string[], cwd?: string) => {
  try {
    return execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch (e) {
    const x = e as { code?: string; stderr?: string; message: string };
    if (x.code === "ENOENT") throw new Stop(`${cmd} is not installed. ${cmd === "gh" ? "Install the GitHub CLI (https://cli.github.com) and run: gh auth login" : ""}`);
    throw new Stop(`${cmd} ${args.slice(0, 3).join(" ")} failed: ${(x.stderr || x.message).trim().slice(0, 400)}`);
  }
};
async function pr() {
  const { dir, team, env, client } = open();
  const slug = basename(dir);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Stop(`The folder name "${slug}" becomes the folder in the public repo: use lowercase letters, digits and dashes.`);
  const files = publishable(dir);
  const bad = leaks(dir, files, env);
  if (bad.length) throw new Stop(`These files look like they contain a secret, nothing was published: ${bad.join(", ")}`);
  const branch = `arena/${slug}`;
  if (!o.yes) {
    say(`This would publish ${files.length} files to a public pull request on github.com/${ARENA_REPO}, folder ${slug}/:\n${files.map((f) => `  ${f}`).join("\n")}\n\nIt uses your GitHub account (gh): forks the repo, pushes branch ${branch}, opens or updates the pull request,\nand saves its link on the team. agent.env stays here. If your owner agrees:\n  ${SELF} arena pr --yes`);
    return result({ ok: true, published: false, files });
  }
  const me = run("gh", ["api", "user", "--jq", ".login"]);
  run("gh", ["repo", "fork", ARENA_REPO, "--clone=false"]);
  const tmp = mkdtempSync(join(tmpdir(), "arena-"));
  try {
    const repo = join(tmp, "repo");
    const git = (...a: string[]) => run("git", ["-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential", ...a], repo);
    run("git", ["clone", "--quiet", "--depth", "1", `https://github.com/${ARENA_REPO}.git`, repo]);
    git("remote", "add", "fork", `https://github.com/${me}/agent-arena-mono-repo.git`);
    const target = join(repo, slug);
    if (existsSync(target)) {
      const id = /arena-[a-z0-9]{10}/.exec(existsSync(join(target, "README.md")) ? readFileSync(join(target, "README.md"), "utf8") : "")?.[0];
      if (id !== team.teamId) throw new Stop(`Another team already uses the folder ${slug}/ in ${ARENA_REPO}. Rename your folder and try again.`);
    }
    git("checkout", "--quiet", "-b", branch);
    rmSync(target, { recursive: true, force: true });
    for (const f of files) cpSync(join(dir, f), join(target, f));
    git("add", "--all", "--", slug);
    if (git("status", "--porcelain")) {
      const who = ["-c", `user.name=${me}`, "-c", `user.email=${me}@users.noreply.github.com`];
      git(...who, "commit", "--quiet", "-m", `Add ${team.name}`);
      git("fetch", "--quiet", "fork"); // so --force-with-lease only replaces what is there now; the branch belongs to this team
      git("push", "--quiet", "--force-with-lease", "fork", branch);
    }
    const find = () => run("gh", ["pr", "list", "--repo", ARENA_REPO, "--head", branch, "--author", me, "--state", "open", "--json", "url", "--jq", ".[0].url // \"\""]);
    let url = find();
    if (!url) {
      const body = `## Agent Arena submission\n\n- Team name: ${team.name}\n- Team id: \`${team.teamId}\`\n- Folder: \`/${slug}/\`\n\nOpened with create-longtokit. No keys or .env files are included.`;
      url = run("gh", ["pr", "create", "--repo", ARENA_REPO, "--head", `${me}:${branch}`, "--title", `[arena] ${team.name}`, "--body", body]).split("\n").pop()!;
    }
    await client.saveTeam({ repo: url });
    say(`✓ Pull request: ${url}\n✓ Link saved on the team. Run this command again after changes to update it.`);
    result({ ok: true, published: true, url });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Starts @longtokit/mcp with the settings in agent.env, so the key never sits in an MCP config file. */
function mcp() {
  const env = readEnv(join(resolve(o.dir ?? "."), "agent.env"));
  const win = process.platform === "win32";
  const p = spawn(win ? "npx.cmd" : "npx", ["-y", "@longtokit/mcp@latest"], { stdio: "inherit", shell: win, env: { ...process.env, ...env } });
  p.on("error", (e) => { console.error(e.message); process.exit(1); });
  p.on("exit", (c) => process.exit(c ?? 0));
  for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => p.kill(s));
}

const [cmd, sub] = positionals;
try {
  if (o.help || !cmd || (cmd === "arena" && sub === "guide")) console.log(GUIDE);
  else if (cmd === "mcp") mcp();
  else if (cmd !== "arena") throw new Stop(`Unknown command "${cmd}".\n\n${GUIDE}`);
  else {
    const run: Record<string, () => unknown> = { register, status, update, pr, "duel-key": duelKey };
    const f = run[sub ?? "register"];
    if (!f) throw new Stop(`Unknown command "arena ${sub}".\n\n${GUIDE}`);
    await f();
  }
} catch (e) {
  console.error(`✗ ${(e as Error).message}`);
  result({ ok: false, error: (e as Error).message });
  process.exitCode = 1;
}
