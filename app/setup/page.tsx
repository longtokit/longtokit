"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useReadContract } from "wagmi";
import { sepolia } from "wagmi/chains";
import { formatEther } from "viem";
import { Check, Dices, Rocket } from "lucide-react";
import { Addr, Badge, NextStep, Page, PageHead, Timeline, useRunner } from "@/components/ui";
import { useDeployment } from "@/components/deployment";
import { useI18n } from "@/components/i18n";
import { deployAll, setupVrf, type Deployment } from "@/lib/actions";
import { FAUCETS, SEPOLIA, VRF_COORDINATOR_ABI } from "@/lib/chain";
import { SolanaSetup } from "./solana-setup";

type SetupTab = "evm" | "solana";
/** Two independent setups: the Chainlink contracts on Ethereum Sepolia, and the Solana Mainnet services. */
function SetupTabs({ tab, onPick }: { tab: SetupTab; onPick: (t: SetupTab) => void }) {
  return (
    <div className="tabs mt" role="tablist" style={{ flexWrap: "wrap" }}>
      {(
        [
          ["evm", "Ethereum Sepolia", "EVM"],
          ["solana", "Solana Mainnet", "SOL"],
        ] as const
      ).map(([k, label, tag]) => (
        <button key={k} role="tab" aria-selected={tab === k} className={`tab${tab === k ? " active" : ""}`} onClick={() => onPick(k)}>
          {label}
          <span className="tab-live" style={k === "solana" ? { color: "rgb(124 58 237)", background: "rgb(124 58 237 / .1)" } : { color: "rgb(var(--brand))", background: "rgb(var(--brand) / .1)" }}>{tag}</span>
        </button>
      ))}
    </div>
  );
}

const CONTRACTS = [
  ["LongToOracle", "CRE receiver: prices + risk"],
  ["RugGuard", "blocks risky swaps"],
  ["HybridSanityChecker", "reads Chainlink ETH/USD"],
  ["FairAirdrop", "Chainlink VRF consumer"],
  ["MockRouter", "stand-in DEX for swaps"],
  ["ReportRelay", "delivers reports, reverts on failure"],
] as const;

export default function SetupPage() {
  const { L } = useI18n();
  const { deployment, source, publicDeployment, save } = useDeployment();
  const [showAdmin, setShowAdmin] = useState(false);
  const [published, setPublished] = useState<string>("");
  const isLocal = typeof window !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);
  const [tab, setTab] = useState<SetupTab>("evm");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("chain") === "solana") setTab("solana");
  }, []);
  const pick = (t: SetupTab) => {
    setTab(t);
    const u = new URL(window.location.href);
    if (t === "solana") u.searchParams.set("chain", "solana");
    else u.searchParams.delete("chain");
    window.history.replaceState(null, "", u.toString());
  };
  const tabs = <SetupTabs tab={tab} onPick={pick} />;

  const publish = async () => {
    const r = await fetch("/api/dev/deployment", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(deployment) });
    setPublished(r.ok ? "Saved to lib/deployment.json. Rebuild/redeploy the site and every visitor uses these contracts." : (await r.json()).error);
  };

  if (tab === "solana") return <SolanaSetup tabs={tabs} />;
  if (publicDeployment && !showAdmin && source !== "own") {
    return (
      <Page>
        <PageHead
          eyebrow={L({ en: "Live on Ethereum Sepolia", vi: "Đang chạy trên Ethereum Sepolia" })}
          title={L({ en: "Nothing to set up", vi: "Không cần cài đặt gì" })}
          sub={L({ en: "Everyone using this site shares the same LongToKit contracts. Connect a wallet with a little Sepolia ETH and start on the oracle page.", vi: "Mọi người dùng trang này chia sẻ chung một bộ hợp đồng LongToKit. Kết nối ví có chút Sepolia ETH và bắt đầu ở trang oracle." })}
          action={<NextStep href="/oracle" label="Open the oracle" />}
        />
        {tabs}
        <PublicStatus d={publicDeployment} />
        <div className="mt-l">
          <button className="btn outline sm" onClick={() => setShowAdmin(true)}>Deploy your own copy instead</button>
        </div>
      </Page>
    );
  }
  return <AdminSetup {...{ deployment, save, isLocal, publish, published, source, publicDeployment, tabs }} />;
}

function PublicStatus({ d }: { d: Deployment }) {
  const sub = useReadContract({
    chainId: sepolia.id,
    address: SEPOLIA.vrfCoordinator,
    abi: VRF_COORDINATOR_ABI,
    functionName: "getSubscription",
    args: d.vrfSubId ? [BigInt(d.vrfSubId)] : undefined,
    query: { enabled: Boolean(d.vrfSubId) },
  });
  return (
    <div className="grid g2 mt">
      <div className="card">
        <h3>Shared contracts</h3>
        <table className="kv mt">
          <tbody>
            {CONTRACTS.map(([k, desc]) => (
              <tr key={k}><td>{k} <span className="muted">· {desc}</span></td><td>{d[k] ? <Addr a={d[k]} /> : <span className="muted">–</span>}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card">
        <h3>What you need</h3>
        <table className="kv mt">
          <tbody>
            <tr><td>Check tokens, read prices and risk</td><td><Badge kind="ok">nothing</Badge></td></tr>
            <tr><td>Update oracle, try swaps, run an airdrop</td><td><a className="link" href={FAUCETS.eth} target="_blank" rel="noreferrer">Sepolia ETH ↗</a></td></tr>
            <tr><td>Pay for the agent API (x402)</td><td><a className="link" href={FAUCETS.usdc} target="_blank" rel="noreferrer">Sepolia USDC ↗</a></td></tr>
            <tr><td>Chainlink VRF subscription</td><td>{sub.data ? `${Number(formatEther(sub.data[1])).toFixed(3)} ETH · ${sub.data[2]} draws` : "…"}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AdminSetup({
  deployment,
  save,
  isLocal,
  publish,
  published,
  source,
  publicDeployment,
  tabs,
}: {
  deployment: Deployment | null;
  save: (d: Deployment | null) => void;
  isLocal: boolean;
  publish: () => void;
  published: string;
  source: string;
  publicDeployment: Deployment | null;
  tabs: ReactNode;
}) {
  const { L } = useI18n();
  const deployRun = useRunner();
  const vrfRun = useRunner();
  const [redeploy, setRedeploy] = useState(false);

  const sub = useReadContract({
    chainId: sepolia.id,
    address: SEPOLIA.vrfCoordinator,
    abi: VRF_COORDINATOR_ABI,
    functionName: "getSubscription",
    args: deployment?.vrfSubId ? [BigInt(deployment.vrfSubId)] : undefined,
    query: { enabled: Boolean(deployment?.vrfSubId), refetchInterval: 20_000 },
  });

  const deployed = !!deployment && !redeploy;
  const vrfReady = !!deployment?.vrfSubId;

  return (
    <Page>
      <PageHead
        eyebrow={L({ en: "Setup · Ethereum Sepolia", vi: "Cài đặt · Ethereum Sepolia" })}
        title={L({ en: "Two clicks to go live", vi: "Hai cú bấm để chạy" })}
        sub={L({ en: "Deploy the contracts and fund Chainlink VRF from your own wallet. You confirm each transaction in MetaMask; you need about 0.2 Sepolia ETH.", vi: "Deploy hợp đồng và nạp Chainlink VRF từ ví của bạn. Bạn xác nhận từng giao dịch trong MetaMask; cần khoảng 0,2 Sepolia ETH." })}
        action={deployed && vrfReady ? <NextStep href="/oracle" label="Everything is ready: open the oracle" /> : undefined}
      />
      {tabs}

      <div className="grid g2 mt">
        <div className="card">
          <div className="card-head">
            <div className="icon"><Rocket size={18} /></div>
            {deployed ? <Badge kind="ok">Deployed</Badge> : <Badge kind="mute">Step 1</Badge>}
          </div>
          <h3>Deploy LongToKit</h3>
          <p>Six contracts wired to Chainlink on Sepolia: CRE forwarder, ETH/USD Data Feed and VRF v2.5.</p>
          <table className="kv mt">
            <tbody>
              {CONTRACTS.map(([k, d]) => (
                <tr key={k}>
                  <td>{k} <span className="muted">· {d}</span></td>
                  <td>{deployment && !redeploy && deployment[k] ? <Addr a={deployment[k]} /> : <span className="muted">{k === "ReportRelay" && deployment ? "added on first oracle update" : "–"}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!deployed ? (
            <button
              className="btn lg mt"
              style={{ width: "100%", justifyContent: "center" }}
              disabled={deployRun.busy}
              onClick={() =>
                deployRun.run(async (w, p, step) => {
                  const oldSub = deployment?.vrfSubId;
                  const d = await deployAll(w, p, { forwarder: SEPOLIA.creMockForwarder, ethUsdFeed: SEPOLIA.ethUsdFeed, vrfCoordinator: SEPOLIA.vrfCoordinator, vrfKeyHash: SEPOLIA.vrfKeyHash }, step);
                  save(d);
                  if (oldSub) {
                    // keep the funded VRF subscription: just attach the new airdrop contract (2 tx, no new ETH)
                    const subId = await setupVrf(w, p, d, SEPOLIA.vrfKeyHash, "0", step, BigInt(oldSub));
                    save({ ...d, vrfSubId: subId.toString() });
                  }
                  setRedeploy(false);
                })
              }
            >
              {deployRun.busy ? "Deploying…" : deployment?.vrfSubId ? "Redeploy (keeps your VRF subscription)" : "Deploy contracts"}
            </button>
          ) : (
            <button className="btn outline sm mt" onClick={() => setRedeploy(true)}>Redeploy from scratch</button>
          )}
          <Timeline lines={deployRun.lines} busy={deployRun.busy} />
        </div>

        <div className="card">
          <div className="card-head">
            <div className="icon"><Dices size={18} /></div>
            {vrfReady ? <Badge kind="ok">Funded</Badge> : <Badge kind="mute">Step 2</Badge>}
          </div>
          <h3>Fund Chainlink VRF</h3>
          <p>Creates a VRF v2.5 subscription, funds it with 0.1 Sepolia ETH and authorises the airdrop contract to request randomness.</p>
          {vrfReady && (
            <table className="kv mt">
              <tbody>
                <tr><td>Subscription</td><td className="mono">{deployment!.vrfSubId!.slice(0, 10)}…</td></tr>
                <tr><td>Balance</td><td>{sub.data ? `${Number(formatEther(sub.data[1])).toFixed(4)} ETH` : "…"}</td></tr>
                <tr><td>Random draws served</td><td>{sub.data ? sub.data[2].toString() : "…"}</td></tr>
              </tbody>
            </table>
          )}
          <button
            className={`btn ${vrfReady ? "outline sm" : "lg"} mt`}
            style={vrfReady ? undefined : { width: "100%", justifyContent: "center" }}
            disabled={!deployed || vrfRun.busy}
            onClick={() =>
              vrfRun.run(async (w, p, step) => {
                const subId = await setupVrf(w, p, deployment!, SEPOLIA.vrfKeyHash, "0.1", step);
                save({ ...deployment!, vrfSubId: subId.toString() });
              })
            }
          >
            {vrfRun.busy ? "Setting up… (4 confirmations)" : vrfReady ? "Create a new subscription" : "Set up VRF"}
          </button>
          {!deployed && <p className="muted mt">Available after step 1.</p>}
          <Timeline lines={vrfRun.lines} busy={vrfRun.busy} />
        </div>
      </div>

      {isLocal && deployed && (
        <div className="alert info mt-l">
          <span><b>Make it public.</b> Save these addresses into the app so every visitor of the deployed site shares them.</span>
          <button className="btn sm" onClick={publish}>Publish for everyone</button>
        </div>
      )}
      {published && <div className="muted mt">{published}</div>}
      {source === "own" && publicDeployment && (
        <div className="mt"><button className="btn outline sm" onClick={() => save(null)}>Switch back to the public deployment</button></div>
      )}
      {deployed && vrfReady && (
        <div className="alert ok mt-l">
          <span className="row" style={{ gap: 8 }}><Check size={16} /> <b>LongToKit is live on Sepolia.</b> Next, push live CoinGecko data onto the oracle.</span>
          <NextStep href="/oracle" label="Open the oracle" />
        </div>
      )}
    </Page>
  );
}
