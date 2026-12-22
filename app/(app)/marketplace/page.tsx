"use client";
import { useI18n } from "@/components/i18n";
import { readJson } from "@/lib/read-json";
import { urls } from "@/lib/hosts";
import { useEffect, useState } from "react";
import { useConfig, useConnect, useSwitchChain } from "wagmi";
import { getAccount, getWalletClient } from "wagmi/actions";
import { base, baseSepolia, sepolia } from "wagmi/chains";
import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm";
import { ArrowLeftRight, Coins, Dices, Scale, ShieldCheck } from "lucide-react";
import { Badge, Page, PageHead, Timeline, usePreferredConnector, walletErrorText, type LogLine } from "@/components/ui";
import { defaultTokens, useTokenLists } from "@/components/token-picker";

type TierId = "testnet" | "base-mainnet" | "solana-mainnet";
type Svc = { id: string; endpoint: string; price: string; description: string; chainlink: string[] };
type PayOpt = { network: string; label: string; asset: string; payTo: string; family: "evm" | "solana" };
type Tier = { id: TierId; label: string; mainnet: boolean; status: "live" | "preview" | "not_configured"; basePath: string; facilitator: string | null; missing: string[]; paymentOptions: PayOpt[]; services: Svc[] };
type Catalog = { payments: { payTo?: string; network?: string }; paymentOptions?: PayOpt[]; services: Svc[]; tiers?: Tier[] };

const TIER_IDS: TierId[] = ["testnet", "base-mainnet", "solana-mainnet"];
const CHAINS: Record<number, { name: string; explorer: string }> = {
  [sepolia.id]: { name: "Ethereum Sepolia", explorer: "https://sepolia.etherscan.io" },
  [baseSepolia.id]: { name: "Base Sepolia", explorer: "https://sepolia.basescan.org" },
  [base.id]: { name: "Base", explorer: "https://basescan.org" },
};
const ICON: Record<string, typeof Coins> = { "longtail.risk": ShieldCheck, "longtail.sanity": Scale, "longtail.airdrop": Dices, "longtail.quote": ArrowLeftRight };
const TITLE: Record<string, string> = { "longtail.risk": "Rug risk score", "longtail.sanity": "Price check", "longtail.airdrop": "Airdrop list", "longtail.quote": "Safe swap quote" };
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

function decode(h: string | null) {
  if (!h) return null;
  try {
    return JSON.parse(atob(h));
  } catch {
    return null;
  }
}
const short = (a: string) => (a.length > 16 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);
function addrUrl(network: string, a: string) {
  if (network.startsWith("solana:")) return `https://solscan.io/account/${a}${network.includes("EtWTRAB") ? "?cluster=devnet" : ""}`;
  const id = Number(network.split(":")[1]);
  return `${CHAINS[id]?.explorer ?? "https://basescan.org"}/address/${a}`;
}
function txUrl(network: string, tx: string) {
  if (network.startsWith("solana:")) return `https://solscan.io/tx/${tx}${network.includes("EtWTRAB") ? "?cluster=devnet" : ""}`;
  const id = Number(network.split(":")[1]);
  return `${CHAINS[id]?.explorer ?? "https://basescan.org"}/tx/${tx}`;
}

export default function MarketplacePage() {
  const { L } = useI18n();
  const [cat, setCat] = useState<Catalog | null>(null);
  const [tab, setTab] = useState<TierId>("testnet");
  const lists = useTokenLists("base");
  const token = defaultTokens(lists, 1)[0];
  const [lines, setLines] = useState<LogLine[]>([]);
  const [result, setResult] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const config = useConfig();
  const { connectAsync } = useConnect();
  const connector = usePreferredConnector();
  const { switchChainAsync } = useSwitchChain();
  const [origin, setOrigin] = useState("https://your-longtokit.app");

  useEffect(() => {
    fetch("/api/catalog").then((r) => r.json()).then(setCat);
    setOrigin(urls().api || window.location.origin);
    const q = new URLSearchParams(window.location.search).get("tier") as TierId | null;
    if (q && TIER_IDS.includes(q)) setTab(q);
  }, []);
  function pick(t: TierId) {
    setTab(t);
    setLines([]);
    setResult(null);
    const u = new URL(window.location.href);
    u.searchParams.set("tier", t);
    window.history.replaceState(null, "", u.toString());
  }

  const tiers = cat?.tiers ?? [];
  const tier = tiers.find((t) => t.id === tab);
  // testnet keeps the original behaviour: pay on the server's EVM test network
  const testNetwork = cat?.payments.network ?? "eip155:11155111";
  const evmOpt = tier?.paymentOptions.find((o) => o.family === "evm");
  const payNetwork = tab === "testnet" ? testNetwork : evmOpt?.network ?? "";
  const payChainId = Number(payNetwork.split(":")[1] || sepolia.id) as typeof sepolia.id | typeof baseSepolia.id | typeof base.id;
  const chainInfo = CHAINS[payChainId] ?? CHAINS[sepolia.id];
  const live = tier?.status === "live";
  const canWalletPay = tab === "testnet" ? Boolean(cat?.payments.payTo) : tab === "base-mainnet" && live && !!evmOpt;

  function urlFor(s: Svc) {
    const path = s.endpoint.split(" ")[1].split("?")[0];
    if (s.id === "longtail.quote") return `${path}?outputMint=${BONK}&amount=1000000`;
    return path.replace(":network", token?.network ?? "base").replace(":address", token?.address ?? "");
  }

  /** Call without paying: shows the 402 invoice (or the 503 "not configured" answer). Nothing is signed. */
  async function invoice(s: Svc) {
    setBusy(s.id + ":inv");
    setResult(null);
    setLines([]);
    const log = (l: LogLine) => setLines((ls) => [...ls, l]);
    try {
      const r = await fetch(urlFor(s));
      const pr = decode(r.headers.get("PAYMENT-REQUIRED"));
      if (r.status === 402 && pr) {
        log({ msg: `HTTP 402: the server asks for ${s.price} before answering. Nothing was paid.` });
        setResult({ status: 402, x402Version: pr.x402Version, resource: pr.resource, accepts: pr.accepts });
      } else {
        const body = await r.json().catch(() => ({}));
        log({ msg: `HTTP ${r.status}`, error: r.status >= 400 });
        setResult(body);
      }
    } catch (e) {
      log({ msg: (e as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  }

  async function call(s: Svc) {
    if (!token) return;
    setBusy(s.id);
    setResult(null);
    setLines([]);
    const log = (l: LogLine) => setLines((ls) => [...ls, l]);
    try {
      let f: typeof fetch = fetch;
      if (canWalletPay) {
        // connect first, switch chain as a separate step (avoids the MetaMask "origin" bug)
        // Read the wallet state fresh (not from the last render), so one click does connect → switch → pay.
        if (getAccount(config).status !== "connected") {
          if (!connector) throw new Error("No EVM wallet found. Install MetaMask.");
          log({ msg: "Connecting wallet…" });
          await connectAsync({ connector });
        }
        if (getAccount(config).chainId !== payChainId) {
          log({ msg: `Switching wallet to ${chainInfo.name}…` });
          await switchChainAsync({ chainId: payChainId });
        }
        const wallet = await getWalletClient(config, { chainId: payChainId });
        const address = wallet.account.address;
        const signer = {
          address,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          signTypedData: (m: any) => wallet.signTypedData({ account: address, ...m }),
        };
        f = wrapFetchWithPaymentFromConfig(fetch, { schemes: [{ network: payNetwork as `${string}:${string}`, client: new ExactEvmScheme(signer) }] });
        log({ msg: `Server asked for ${s.price} (HTTP 402). Sign the ${tab === "testnet" ? "test " : ""}USDC payment in your wallet (no gas)…` });
      }
      const r = await f(urlFor(s));
      const settle = decode(r.headers.get("PAYMENT-RESPONSE") ?? r.headers.get("X-PAYMENT-RESPONSE"));
      const body = await readJson<any>(r);
      if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
      log({ msg: canWalletPay ? `Paid ${s.price} and got the answer` : "Answer received" });
      if (settle?.transaction) log({ msg: `USDC settled on ${chainInfo.name}: ${txUrl(payNetwork, settle.transaction)}` });
      setResult(body);
    } catch (e) {
      log({ msg: walletErrorText(e), error: true });
    } finally {
      setBusy(null);
    }
  }

  const statusBadge = (t: Tier) =>
    t.status === "live" ? (
      <span className="tab-live">{t.mainnet ? "live" : L({ en: "on", vi: "bật" })}</span>
    ) : t.status === "preview" ? (
      <span className="tab-live" style={{ color: "rgb(var(--brand))", background: "rgb(var(--brand) / .1)" }}>free</span>
    ) : (
      <span className="tab-live" style={{ color: "rgb(var(--ink-2))", background: "rgb(var(--ink-2) / .1)" }}>{L({ en: "setup", vi: "chưa cấu hình" })}</span>
    );

  const services = tier?.services ?? cat?.services ?? [];
  const sdkTier = tab;
  const riskPath = `${tier?.basePath ?? "/api"}/risk/solana/${BONK}`;

  return (
    <Page>
      <PageHead
        docs="https://www.x402.org"
        eyebrow={L({ en: "05 · x402 + CRE workflows", vi: "05 · x402 + CRE workflows" })}
        title={L({ en: "Agent API", vi: "Agent API" })}
        sub={L({
          en: "Every check on this site is also an API an AI agent can call and pay for per request in USDC, using the x402 standard. No sign-up and no API key: the HTTP 402 response is the invoice. Pick where your agent pays: test USDC, or real USDC on Base or Solana.",
          vi: "Mọi phép kiểm tra trên trang này cũng là API mà AI agent gọi và trả tiền theo lần bằng USDC qua chuẩn x402. Không đăng ký, không API key: phản hồi HTTP 402 chính là hoá đơn. Chọn nơi agent trả tiền: USDC thử nghiệm, hoặc USDC thật trên Base hay Solana.",
        })}
        action={
          tier ? (
            <Badge kind={tier.status === "live" ? (tier.mainnet ? "ok" : "ok") : tier.status === "preview" ? "info" : "mute"}>
              {tier.status === "live" ? `Payments on · USDC on ${tier.paymentOptions.map((o) => o.label).join(" / ")}` : tier.status === "preview" ? "Free preview mode" : L({ en: "Not configured yet", vi: "Chưa cấu hình" })}
            </Badge>
          ) : undefined
        }
      />

      <div className="tabs mt" role="tablist" style={{ flexWrap: "wrap" }}>
        {TIER_IDS.map((id) => {
          const t = tiers.find((x) => x.id === id);
          const label = id === "testnet" ? "Testnet / Devnet" : id === "base-mainnet" ? "Base Mainnet" : "Solana Mainnet";
          return (
            <button key={id} role="tab" aria-selected={tab === id} className={`tab${tab === id ? " active" : ""}`} onClick={() => pick(id)}>
              {label}
              {t && statusBadge(t)}
            </button>
          );
        })}
      </div>

      {tier?.mainnet && (
        <div className="card mt">
          <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
            <h3 style={{ margin: 0 }}>{tier.label} · {L({ en: "real USDC", vi: "USDC thật" })}</h3>
            <span className="mono muted" style={{ fontSize: 12.5 }}>{tier.basePath}/…</span>
          </div>
          {tier.status === "live" ? (
            <table className="table mt">
              <tbody>
                {tier.paymentOptions.map((o) => (
                  <tr key={o.network}>
                    <td><b>USDC · {o.label}</b><div className="mono muted" style={{ fontSize: 12 }}>{o.network}</div></td>
                    <td className="mono muted" style={{ fontSize: 12.5 }}>
                      {L({ en: "to", vi: "nhận" })} <a href={addrUrl(o.network, o.payTo)} target="_blank" rel="noreferrer">{short(o.payTo)}</a>
                      <div>USDC <a href={addrUrl(o.network, o.asset)} target="_blank" rel="noreferrer">{short(o.asset)}</a></div>
                    </td>
                    <td className="muted" style={{ fontSize: 12.5 }}>{L({ en: "Facilitator", vi: "Facilitator" })}: {tier.facilitator === "cdp" ? "Coinbase CDP" : tier.facilitator === "custom" ? L({ en: "custom", vi: "tuỳ chỉnh" }) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="mt">
              <p style={{ marginTop: 0 }}>
                {L({
                  en: "This tier is ready in code but the server owner has not set it up yet, so its endpoints answer 503 and never run for free. To turn it on, set these environment variables and redeploy:",
                  vi: "Tier này đã có sẵn trong code nhưng chủ server chưa cấu hình, nên các endpoint trả 503 và không bao giờ chạy miễn phí. Để bật, đặt các biến môi trường sau rồi deploy lại:",
                })}
              </p>
              <pre className="code">{tier.missing.map((m) => `${m.split(" ")[0]}=…${m.includes("(") ? `   # ${m.slice(m.indexOf("(") + 1, -1)}` : ""}`).join("\n")}</pre>
              <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>
                {L({ en: "Step-by-step guide: docs/agent-api in the repo. CDP keys come from portal.cdp.coinbase.com; the first 1,000 settlements a month are free.", vi: "Hướng dẫn từng bước: docs/agent-api trong repo. Khoá CDP lấy tại portal.cdp.coinbase.com; 1.000 giao dịch settle đầu tiên mỗi tháng miễn phí." })}
              </p>
            </div>
          )}
        </div>
      )}

      {tab === "testnet" && cat?.paymentOptions && cat.paymentOptions.length > 0 && (
        <div className="card mt">
          <div className="row between">
            <h3 style={{ margin: 0 }}>{L({ en: "Accepted payments", vi: "Cách thanh toán được chấp nhận" })}</h3>
            <span className="muted" style={{ fontSize: 13 }}>{L({ en: "The 402 response lists all of them; your agent pays with the one it supports.", vi: "Phản hồi 402 liệt kê tất cả; agent trả bằng cách nó hỗ trợ." })}</span>
          </div>
          <table className="table mt">
            <tbody>
              {cat.paymentOptions.map((o) => (
                <tr key={o.network}>
                  <td><b>USDC · {o.label}</b><div className="mono muted" style={{ fontSize: 12 }}>{o.network}</div></td>
                  <td className="mono muted" style={{ fontSize: 12.5 }}>{L({ en: "to", vi: "nhận" })} {o.payTo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="grid g3 mt">
        {services.map((s) => {
          const Icon = ICON[s.id] ?? Coins;
          return (
            <div key={s.id} className="card" style={{ display: "flex", flexDirection: "column" }}>
              <div className="card-head">
                <div className="icon"><Icon size={18} /></div>
                <span className="price" style={{ fontWeight: 700, color: "rgb(var(--ok))" }}>{s.price}<span className="muted"> / call</span></span>
              </div>
              <h3>{TITLE[s.id] ?? s.id}</h3>
              <p>{s.description}</p>
              <div className="mono muted mt" style={{ marginBottom: 16, wordBreak: "break-all" }}>{s.endpoint.split("?")[0]}</div>
              <div style={{ marginTop: "auto", display: "grid", gap: 8 }}>
                {tab === "testnet" || canWalletPay ? (
                  <button className="btn" style={{ width: "100%", justifyContent: "center" }} disabled={!!busy || !token} onClick={() => call(s)}>
                    {busy === s.id ? "Calling…" : canWalletPay ? `Pay ${s.price}${tab !== "testnet" ? " (real USDC)" : ""} & call` : "Call it"}
                  </button>
                ) : null}
                {tier?.mainnet && (
                  <button className={canWalletPay ? "btn ghost" : "btn"} style={{ width: "100%", justifyContent: "center" }} disabled={!!busy || !token} onClick={() => invoice(s)}>
                    {busy === s.id + ":inv" ? "Asking…" : L({ en: "See the 402 invoice (free)", vi: "Xem hoá đơn 402 (miễn phí)" })}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {(lines.length > 0 || result !== null) && (
        <div className="card mt">
          <h3>Response{tab !== "testnet" ? ` · ${tier?.label}` : ""}</h3>
          <Timeline lines={lines} busy={!!busy} />
          {result !== null && <pre className="code">{JSON.stringify(result, null, 2)}</pre>}
        </div>
      )}

      <div className="card mt flat">
        <h3>{L({ en: "Same thing from a headless agent", vi: "Gọi từ agent không giao diện" })}</h3>
        {tab === "testnet" ? (
          <>
            <p>{L({ en: "The bundled agent discovers the catalog, pays per call, decides BUY or SKIP and builds an airdrop round:", vi: "Agent mẫu đọc catalog, trả tiền theo lần, quyết định BUY hay SKIP và tạo vòng airdrop:" })}</p>
            <pre className="code">{`npm run agent                 # EVM (Sepolia / Base Sepolia)
npm run sol:keygen            # new Solana payer wallet → .env.local
# devnet USDC: https://faucet.circle.com (Solana Devnet)
npm run agent:sol -- <mint>   # pays 0.01 devnet USDC, prints verdict + Solscan link`}</pre>
          </>
        ) : (
          <>
            <p>
              {tab === "base-mainnet"
                ? L({ en: "Use a NEW wallet that only holds a few USDC on Base (no ETH needed). Never put your main wallet's key in an agent.", vi: "Dùng một ví MỚI chỉ chứa vài USDC trên Base (không cần ETH). Đừng bao giờ đưa khoá ví chính vào agent." })
                : L({ en: "Use a NEW Solana keypair that only holds a few USDC (no SOL needed: the facilitator pays the fee).", vi: "Dùng một keypair Solana MỚI chỉ chứa vài USDC (không cần SOL: facilitator trả phí mạng)." })}
            </p>
            <pre className="code">{tab === "base-mainnet"
              ? `# 1) curl: no payment → HTTP 402 + PAYMENT-REQUIRED header (the invoice)
curl -i ${origin}${riskPath.replace(`solana/${BONK}`, "base/0x940181a94a35a4569e4529a3cdfb74e38fd98631")}

# 2) bundled script (EVM_AGENT_PRIVATE_KEY = fresh wallet with USDC on Base)
LONGTOKIT_API=${origin} npm run agent:base -- 0x940181a94a35a4569e4529a3cdfb74e38fd98631`
              : `# 1) curl: no payment → HTTP 402 + PAYMENT-REQUIRED header (the invoice)
curl -i ${origin}${riskPath}

# 2) bundled script (SOLANA_AGENT_PRIVATE_KEY = fresh keypair with USDC on Solana)
LONGTOKIT_API=${origin} LONGTOKIT_TIER=solana-mainnet npm run agent:sol -- ${BONK}`}</pre>
            <p className="mt">{L({ en: "TypeScript SDK:", vi: "SDK TypeScript:" })}</p>
            <pre className="code">{`import { createLongToKitClient } from "./sdk/longtokit-client"; // from the LongToKit repo

const ltk = await createLongToKitClient({
  api: "${origin}",
  tier: "${sdkTier}",
  ${tab === "base-mainnet" ? "evmPrivateKey: process.env.EVM_AGENT_PRIVATE_KEY" : "solanaSecret: process.env.SOLANA_AGENT_PRIVATE_KEY"},
  maxUsdcPerCall: 0.05,          // refuses anything more expensive
});
const r = await ltk.checkToken("${tab === "base-mainnet" ? "base" : "solana"}", "${tab === "base-mainnet" ? "0x940181a94a35a4569e4529a3cdfb74e38fd98631" : BONK}");
if (!r.safe) throw new Error(\`LongToKit: \${r.verdict}\`);`}</pre>
            <p className="mt">{L({ en: "MCP (Claude Desktop, Cursor…):", vi: "MCP (Claude Desktop, Cursor…):" })}</p>
            <pre className="code">{`"longtokit": {
  "command": "node",
  "args": ["mcp/dist/longtokit-mcp.mjs"],
  "env": {
    "LONGTOKIT_API": "${origin}",
    "LONGTOKIT_TIER": "${sdkTier}",
    "${tab === "base-mainnet" ? "EVM_AGENT_PRIVATE_KEY" : "SOLANA_AGENT_PRIVATE_KEY"}": "<fresh wallet, a few USDC>",
    "MAX_USDC_PER_CALL": "0.05"
  }
}`}</pre>
          </>
        )}
      </div>
    </Page>
  );
}
