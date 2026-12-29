"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useAccount, useConnect, useDisconnect, usePublicClient, useSwitchChain, useWalletClient } from "wagmi";
import { sepolia } from "wagmi/chains";
import type { PublicClient } from "viem";
import { ArrowRight, BookOpen, Bot, Check, ChevronDown, Code2, Compass, ExternalLink, HelpCircle, LayoutGrid, Loader2, Menu, Search, Trophy, Wallet as WalletIcon, Workflow, X, type LucideIcon } from "lucide-react";
import { addrUrl, txUrl } from "@/lib/chain";
import type { Wallet } from "@/lib/actions";
import { useDeployment } from "./deployment";
import { PhantomButton, WatchlistSync } from "./solana-auth";
import { WalletMenu } from "./wallet-menu";
import { LangToggle, useI18n, type Bi, type TKey } from "./i18n";
import { WatchCount, WatchToast } from "./watch-button";
import { NETWORKS, UI_NETWORKS, parseTokenRef, type UiNetwork } from "@/core/networks";

export type NavItem = { href: string; key?: TKey; label?: Bi; external?: boolean; badge?: "new" | "count" | "live"; tag?: string };
export type NavGroup = { id: string; label: Bi; icon: LucideIcon; href?: string; items?: NavItem[]; highlight?: boolean };

/** Sidebar, grouped like app.chain.link (Platform → CRE → Discover / Agents / Templates …). */
export const NAV_GROUPS: NavGroup[] = [
  { id: "home", label: { en: "Overview", vi: "Tổng quan" }, icon: LayoutGrid, href: "/" },
  {
    id: "challenges",
    label: { en: "Challenges", vi: "Challenges" },
    icon: Trophy,
    highlight: true,
    items: [
      { href: "/leaderboard", label: { en: "Leaderboard", vi: "Bảng xếp hạng" }, badge: "live" },
      { href: "/challenges/rug-hunter", label: { en: "Rug Hunter Weekly", vi: "Rug Hunter Weekly" }, badge: "live" },
      { href: "/challenges/agent-arena", label: { en: "Agent Arena", vi: "Agent Arena" }, tag: "Dev" },
      { href: "/challenges/rug-duel", label: { en: "Rug Duel", vi: "Rug Duel" }, tag: "1v1", badge: "new" },
      { href: "/challenges", label: { en: "All challenges", vi: "Tất cả challenge" } },
    ],
  },
  {
    id: "discover",
    label: { en: "Discover", vi: "Khám phá" },
    icon: Compass,
    items: [
      { href: "/insights", label: { en: "Launch health", vi: "Sức khoẻ token mới" }, badge: "new" },
      { href: "/radar", key: "nav.radar" },
      { href: "/watchlist", key: "nav.watchlist", badge: "count" },
      { href: "/stats", label: { en: "Public stats", vi: "Số liệu công khai" } },
    ],
  },
  {
    id: "cre",
    label: { en: "Credentials needed", vi: "Credentials needed" },
    icon: Workflow,
    items: [
      { href: "/oracle", key: "nav.oracle" },
      { href: "/guard", key: "nav.guard" },
      { href: "/sanity", key: "nav.sanity" },
      { href: "/airdrop", key: "nav.airdrop" },
    ],
  },
  {
    id: "agents",
    label: { en: "Agents", vi: "Agents" },
    icon: Bot,
    items: [
      { href: "/agents", label: { en: "Chainlink for Agents", vi: "Chainlink for Agents" }, tag: "EVM" },
      { href: "/agents/solana", label: { en: "Solana AI", vi: "Solana AI" }, tag: "Solana", badge: "new" },
    ],
  },
  {
    id: "dev",
    label: { en: "Developers", vi: "Nhà phát triển" },
    icon: Code2,
    items: [
      { href: "/marketplace", key: "nav.api" },
      { href: "/setup", key: "nav.setup" },
      { href: "/admin", label: { en: "Admin", vi: "Quản trị" } },
    ],
  },
];
/** Flat list (used by the command palette). */
export const NAV: { href: string; key?: TKey; label?: Bi }[] = NAV_GROUPS.flatMap((g): { href: string; key?: TKey; label?: Bi }[] =>
  g.href ? [{ href: g.href, label: g.label }] : (g.items ?? []).map((i) => ({ href: i.href, key: i.key, label: i.label })),
);

/** The logo links to the landing page. */
export const LANDING_URL = "https://longtokit.xyz";

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <span className="logo">
      <svg width="28" height="28" viewBox="0 0 26 26" aria-hidden>
        <rect width="26" height="26" rx="7" fill="rgb(55 91 210)" />
        <path d="M6.5 8.5C14 8.5 12 17.5 19.5 17.5" stroke="white" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <circle cx="6.5" cy="8.5" r="1.9" fill="white" />
        <circle cx="19.5" cy="17.5" r="1.9" fill="white" />
      </svg>
      {!compact && (
        <span>
          LongTo<b>Kit</b>
        </span>
      )}
    </span>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const { t, L } = useI18n();
  const groupActive = (g: NavGroup) => (g.href ? path === g.href : (g.items ?? []).some((i) => path === i.href));
  const [open, setOpen] = useState<Record<string, boolean>>(() => Object.fromEntries(NAV_GROUPS.map((g) => [g.id, true])));
  return (
    <nav className="side-nav" aria-label="Main">
      {NAV_GROUPS.map((g) => {
        const Icon = g.icon;
        const active = groupActive(g);
        if (g.href)
          return (
            <Link key={g.id} href={g.href} onClick={onNavigate} className={`side-group${active ? " active" : ""}`}>
              <Icon size={18} /> <span>{L(g.label)}</span>
            </Link>
          );
        const isOpen = open[g.id] || active;
        return (
          <div key={g.id} className={`side-block${active ? " active" : ""}${g.highlight ? " hot" : ""}`}>
            <button className={`side-group${active ? " active" : ""}${g.highlight ? " hot" : ""}`} onClick={() => setOpen((o) => ({ ...o, [g.id]: !isOpen }))} aria-expanded={isOpen}>
              <Icon size={18} /> <span>{L(g.label)}</span>
              {g.highlight && <span className="side-hot">{L({ en: "Play", vi: "Chơi" })}</span>}
              <ChevronDown size={16} className={`side-chev${isOpen ? " up" : ""}`} />
            </button>
            {isOpen && (
              <div className="side-items">
                {(g.items ?? []).map((i) => (
                  <Link key={i.href} href={i.href} onClick={onNavigate} className={path === i.href ? "active" : ""}>
                    {i.key ? t(i.key) : i.label ? L(i.label) : i.href}
                    {i.badge === "count" && <WatchCount />}
                    {i.tag && <span className={`side-tag ${i.tag.toLowerCase()}`}>{i.tag}</span>}
                    {i.badge === "new" && <span className="side-new">{L({ en: "New", vi: "Mới" })}</span>}
                    {i.badge === "live" && <span className="side-live"><span className="rh-pulse" /> Live</span>}
                  </Link>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <div className="side-sep" />
      <a className="side-group" href="https://docs.chain.link/resources/chainlink-for-agents" target="_blank" rel="noreferrer">
        <BookOpen size={18} /> <span>Docs</span> <ExternalLink size={13} className="side-ext" />
      </a>
      <a className="side-group" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
        <HelpCircle size={18} /> <span>{L({ en: "Data: CoinGecko", vi: "Dữ liệu: CoinGecko" })}</span> <ExternalLink size={13} className="side-ext" />
      </a>
    </nav>
  );
}

/** ⌘K palette: jump to a page, or paste a token address to open its report. */
function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { t, L } = useI18n();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  useEffect(() => {
    if (open) {
      setQ("");
      setSel(0);
    }
  }, [open]);
  if (!open) return null;
  const query = q.trim();
  const ref = parseTokenRef(query);
  const pages = NAV.map((n) => ({ href: n.href, label: n.key ? t(n.key) : L(n.label!) })).concat([{ href: "/agents", label: "Chainlink Agents" }]);
  const uniq = pages.filter((p, i) => pages.findIndex((x) => x.href === p.href) === i);
  const hits = [
    ...(ref ? [{ href: `/t/${ref.network}/${ref.address}`, label: `${L({ en: "Open token report", vi: "Mở báo cáo token" })} ${ref.address.slice(0, 8)}… (${NETWORKS[ref.network]?.label ?? ref.network})` }] : []),
    ...uniq.filter((p) => !query || ref || p.label.toLowerCase().includes(query.toLowerCase()) || p.href.includes(query.toLowerCase())),
  ];
  const go = (href: string) => {
    onClose();
    router.push(href);
  };
  return (
    <div className="cmdk-backdrop" onClick={onClose}>
      <div className="cmdk" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Search">
        <div className="cmdk-in">
          <Search size={17} />
          <input
            autoFocus
            value={q}
            placeholder={L({ en: "Search pages, or paste a token (0x… or Solana mint)", vi: "Tìm trang, hoặc dán địa chỉ token (0x… hoặc mint Solana)" })}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") setSel((s) => Math.min(s + 1, hits.length - 1));
              if (e.key === "ArrowUp") setSel((s) => Math.max(s - 1, 0));
              if (e.key === "Enter" && hits[sel]) go(hits[sel].href);
            }}
          />
          <kbd>esc</kbd>
        </div>
        <div className="cmdk-list">
          {hits.length === 0 && <div className="muted" style={{ padding: 14 }}>{L({ en: "No match", vi: "Không có kết quả" })}</div>}
          {hits.map((h, i) => (
            <button key={h.href} className={i === sel ? "on" : ""} onMouseEnter={() => setSel(i)} onClick={() => go(h.href)}>
              {h.label}
              <span className="mono muted">{h.href}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { t, L } = useI18n();
  const [drawer, setDrawer] = useState(false);
  const [cmdk, setCmdk] = useState(false);
  useEffect(() => setDrawer(false), [path]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdk((v) => !v);
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  return (
    <div className="app">
      <aside className={`side${drawer ? " open" : ""}`}>
        <div className="side-head">
          <a href={LANDING_URL} title="longtokit.xyz"><Logo /></a>
          <button className="side-close" onClick={() => setDrawer(false)} aria-label="Close menu"><X size={18} /></button>
        </div>
        <Sidebar onNavigate={() => setDrawer(false)} />
        <div className="side-lang"><LangToggle /></div>
      </aside>
      {drawer && <div className="side-backdrop" onClick={() => setDrawer(false)} />}
      <div className="app-main">
        <header className="topbar">
          <button className="topbar-menu" onClick={() => setDrawer(true)} aria-label="Open menu"><Menu size={20} /></button>
          <a href={LANDING_URL} className="topbar-logo" title="longtokit.xyz"><Logo /></a>
          <div className="topbar-spacer" />
          <button className="searchbtn" onClick={() => setCmdk(true)} aria-label="Search">
            <Search size={15} />
            <span className="searchbtn-text">{L({ en: "Search", vi: "Tìm kiếm" })}</span>
            <kbd>⌘</kbd>
            <kbd>K</kbd>
          </button>
          <span className="topbar-lang"><LangToggle /></span>
          <PhantomButton />
          <ConnectButton />
        </header>
        <div className="app-content">{children}</div>
        <footer className="foot">
          <span>© 2026 LongToKit · {t("footer.data")} <a href="https://www.coingecko.com" target="_blank" rel="noreferrer">CoinGecko</a></span>
          <span className="foot-links">
            <a href="https://www.npmjs.com/~longtokit" target="_blank" rel="noreferrer">NpmJS ~longtokit</a>
            <a href="https://x.com/longtokit" target="_blank" rel="noreferrer">Follow X</a>
            <a href="https://github.com/longtokit/agent-arena-mono-repo/" target="_blank" rel="noreferrer">Agent Arena Mono Repo</a>
          </span>
        </footer>
      </div>
      <CommandPalette open={cmdk} onClose={() => setCmdk(false)} />
      <WatchToast />
      <WatchlistSync />
    </div>
  );
}

export const short = (a?: string, n = 6) => (a ? `${a.slice(0, n)}…${a.slice(-4)}` : "");

/**
 * Pick the EVM wallet to connect: MetaMask first (EIP-6963 id "io.metamask"), then any other announced wallet,
 * then the generic window.ethereum. Avoids landing on Phantom's EVM provider when both are installed.
 */
export function usePreferredConnector() {
  const { connectors } = useConnect();
  return (
    connectors.find((c) => c.id === "io.metamask") ??
    connectors.find((c) => c.id === "io.metamask.flask") ??
    connectors.find((c) => c.type === "injected" && c.id !== "injected" && !/phantom/i.test(c.id + c.name)) ??
    connectors.find((c) => c.type === "injected" && c.id !== "injected") ??
    connectors[0]
  );
}

/** Wallet errors in plain words. */
export function walletErrorText(e: unknown): string {
  const err = e as { code?: number; cause?: { code?: number }; shortMessage?: string; message?: string };
  const code = err.code ?? err.cause?.code;
  const msg = err.shortMessage ?? err.message ?? String(e);
  if (code === 4001 || /user rejected|denied/i.test(msg)) return "You rejected the request in the wallet.";
  if (code === -32002 || /already pending/i.test(msg)) return "MetaMask already has a request waiting: open the MetaMask extension and approve or reject it.";
  if (/connector not found|provider not found/i.test(msg)) return "No EVM wallet found. Install MetaMask, then reload the page.";
  return msg;
}

export function ConnectButton({ dark }: { dark?: boolean }) {
  const { t, L } = useI18n();
  const { address, isConnected, chainId, connector: active } = useAccount();
  const { connectAsync, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: switching } = useSwitchChain();
  const preferred = usePreferredConnector();
  const [error, setError] = useState<string | null>(null);

  if (!isConnected)
    return (
      <button
        className={`btn sm ${dark ? "white" : ""}`}
        disabled={isPending}
        title={error ?? (preferred ? `${t("wallet.connect")}: ${preferred.name}` : undefined)}
        onClick={async () => {
          setError(null);
          try {
            // connect only; switching network is a separate, user-initiated step (two back-to-back
            // wallet requests make MetaMask fail with "Cannot read properties of undefined (reading 'origin')")
            await connectAsync({ connector: preferred });
          } catch (e) {
            setError(walletErrorText(e));
          }
        }}
      >
        <WalletIcon size={15} /> <span className="cb-text">{isPending ? t("wallet.connecting") : error ? L({ en: "Try again", vi: "Thử lại" }) : t("wallet.connect")}</span>
      </button>
    );
  const onSepolia = chainId === sepolia.id;
  return (
    <WalletMenu
      dark={dark}
      dot={<span className="dot" style={{ color: onSepolia ? "rgb(var(--ok))" : "rgb(var(--warn))" }} />}
      label={onSepolia ? short(address) : t("wallet.switch")}
      address={address ?? ""}
      wallet={active?.name ?? "EVM wallet"}
      network={onSepolia ? "Sepolia" : L({ en: "wrong network", vi: "sai mạng" })}
      explorerUrl={address ? `https://sepolia.etherscan.io/address/${address}` : undefined}
      onDisconnect={() => disconnect()}
      extra={
        !onSepolia ? (
          <button role="menuitem" className="wmenu-item" style={{ color: "rgb(var(--warn))" }} disabled={switching} onClick={() => switchChain({ chainId: sepolia.id })}>
            <WalletIcon size={15} /> {t("wallet.switch")}
          </button>
        ) : null
      }
    />
  );
}

export function Page({ children }: { children: ReactNode }) {
  return <main className="container" style={{ paddingBottom: 20 }}>{children}</main>;
}

/** Page header in the app.chain.link style: big title, then the intro line with Docs + primary action on the right. */
export function PageHead({ eyebrow, title, sub, action, docs }: { eyebrow?: string; title: string; sub: ReactNode; action?: ReactNode; docs?: string }) {
  return (
    <div className="pagehead">
      {eyebrow && <div className="eyebrow">{eyebrow}</div>}
      <h1>{title}</h1>
      <div className="ph-row">
        <p className="sub">{sub}</p>
        {(docs || action) && (
          <div className="ph-actions">
            {docs && (
              <a className="btn outline" href={docs} target="_blank" rel="noreferrer">Docs</a>
            )}
            {action}
          </div>
        )}
      </div>
    </div>
  );
}

/** Shown on pages that need contracts when none are deployed yet. */
export function NeedsDeploy() {
  const { deployment } = useDeployment();
  if (deployment) return null;
  return (
    <div className="alert warn mt">
      <div>
        <b>Contracts are not deployed yet.</b> <span className="muted">Deploy once from your wallet (about 2 minutes) and every page lights up.</span>
      </div>
      <Link href="/setup" className="btn sm">Open setup <ArrowRight size={14} /></Link>
    </div>
  );
}

export function NextStep({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="btn outline sm">
      {label} <ArrowRight size={14} />
    </Link>
  );
}

export function Addr({ a }: { a?: string }) {
  if (!a) return null;
  return (
    <a className="mono link" href={addrUrl(a)} target="_blank" rel="noreferrer">
      {short(a, 8)}
    </a>
  );
}

export function Badge({ kind, children }: { kind: "ok" | "bad" | "warn" | "info" | "mute"; children: ReactNode }) {
  return <span className={`badge ${kind}`}><span className="dot" />{children}</span>;
}

export function Verdict({ v }: { v: string }) {
  const kind = ["SAFE", "OK", "PASS", "CONSISTENT", "DONE"].includes(v) ? "ok" : v === "CAUTION" ? "warn" : "bad";
  return <Badge kind={kind}>{v}</Badge>;
}

export type LogLine = { msg: string; hash?: string; error?: boolean };

export function Timeline({ lines, busy }: { lines: LogLine[]; busy?: boolean }) {
  if (!lines.length) return null;
  return (
    <ul className="timeline">
      {lines.map((l, i) => {
        const last = i === lines.length - 1;
        const state = l.error ? "err" : last && busy ? "run" : "done";
        return (
          <li key={i}>
            <span className={`ti ${state}`}>
              {state === "err" ? <X size={11} /> : state === "run" ? <Loader2 size={11} className="spin" /> : <Check size={11} />}
            </span>
            <span className={l.error ? "bad-t" : ""} style={{ overflowWrap: "anywhere" }}>{l.msg}</span>
            {l.hash ? (
              <a href={txUrl(l.hash)} target="_blank" rel="noreferrer" className="mono link row" style={{ gap: 4 }}>
                {short(l.hash, 8)} <ExternalLink size={12} />
              </a>
            ) : <span />}
          </li>
        );
      })}
    </ul>
  );
}

/** Runs a wallet action with a step log; connects the wallet and switches to Sepolia automatically. */
export function useRunner() {
  const { data: wallet } = useWalletClient({ chainId: sepolia.id });
  const pub = usePublicClient({ chainId: sepolia.id }) as PublicClient | undefined;
  const { chainId, isConnected } = useAccount();
  const { connectAsync } = useConnect();
  const preferred = usePreferredConnector();
  const { switchChainAsync } = useSwitchChain();
  const [lines, setLines] = useState<LogLine[]>([]);
  const [busy, setBusy] = useState(false);

  const run = async <T,>(fn: (w: Wallet, p: PublicClient, step: (m: string, h?: string) => void) => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setLines([]);
    const step = (msg: string, hash?: string) =>
      setLines((ls) => {
        const last = ls[ls.length - 1];
        if (hash && last && !last.hash && last.msg.includes("confirm in your wallet")) return [...ls.slice(0, -1), { msg, hash }];
        if (hash && last && last.hash === hash) return [...ls.slice(0, -1), { msg, hash }];
        return [...ls, { msg, hash }];
      });
    try {
      let current = chainId;
      if (!isConnected) {
        step("Connecting wallet…");
        const res = await connectAsync({ connector: preferred });
        current = res.chainId;
      }
      if (current !== sepolia.id) {
        step("Switching to Sepolia…");
        await switchChainAsync({ chainId: sepolia.id });
      }
      if (!wallet || !pub) throw new Error("Wallet connected. Click the button again to continue.");
      return await fn(wallet as Wallet, pub, step);
    } catch (e) {
      const msg = walletErrorText(e);
      const friendly = /insufficient funds|exceeds the balance/i.test(msg)
          ? "Not enough Sepolia ETH for gas. Get some free at faucets.chain.link/sepolia and try again."
          : msg;
      setLines((ls) => [...ls, { msg: friendly, error: true }]);
    } finally {
      setBusy(false);
    }
  };
  return { run, lines, busy, pub };
}

export const fmt = (n: number | null | undefined, d = 2) =>
  n === null || n === undefined || Number.isNaN(n) ? "n/a" : Number(n).toLocaleString("en-US", { maximumFractionDigits: d });
export const usd = (n: number) => (!n ? "$0" : n >= 1 ? `$${fmt(n, 2)}` : `$${Number(n).toPrecision(4)}`);
export const usdCompact = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}k` : `$${fmt(n, 0)}`);

export function RiskMeter({ score }: { score: number }) {
  const color = score <= 30 ? "rgb(var(--ok))" : score <= 60 ? "rgb(var(--warn))" : "rgb(var(--bad))";
  return (
    <div className="meter" style={{ width: 90 }}>
      <div style={{ width: `${Math.max(score, 3)}%`, background: color }} />
    </div>
  );
}

// ---------------- Network switch (Base / Solana) ----------------
const NET_KEY = "longtail.network";
const NET_EVT = "longtail-network";
const NET_DOT: Record<string, string> = { base: "#0052FF", solana: "linear-gradient(135deg,#9945FF,#14F195)" };

/** The network the user is browsing (URL ?network= wins, then the last choice, default Base). Shared across pages. */
export function useUiNetwork(): [UiNetwork, (n: UiNetwork) => void] {
  const [net, setNet] = useState<UiNetwork>("base");
  useEffect(() => {
    const pick = () => {
      let n: string | null = null;
      try {
        n = new URLSearchParams(window.location.search).get("network") ?? localStorage.getItem(NET_KEY);
      } catch {
        /* ignore */
      }
      if (n && (UI_NETWORKS as readonly string[]).includes(n)) setNet(n as UiNetwork);
    };
    pick();
    window.addEventListener(NET_EVT, pick);
    return () => window.removeEventListener(NET_EVT, pick);
  }, []);
  const set = (n: UiNetwork) => {
    setNet(n);
    try {
      localStorage.setItem(NET_KEY, n);
      const u = new URL(window.location.href);
      u.searchParams.set("network", n);
      window.history.replaceState(null, "", u.toString());
      window.dispatchEvent(new Event(NET_EVT));
    } catch {
      /* ignore */
    }
  };
  return [net, set];
}

export function NetworkSwitch({ value, onChange }: { value: string; onChange: (n: UiNetwork) => void }) {
  return (
    <div className="netswitch" role="tablist" aria-label="Network">
      {UI_NETWORKS.map((n) => (
        <button key={n} role="tab" aria-selected={value === n} className={value === n ? "on" : ""} onClick={() => onChange(n)}>
          <span className="netdot" style={{ background: NET_DOT[n] }} /> {NETWORKS[n].label}
        </button>
      ))}
    </div>
  );
}

export function NetBadge({ network }: { network: string }) {
  return (
    <span className="netbadge">
      <span className="netdot" style={{ background: NET_DOT[network] ?? "rgb(var(--ink-3))" }} /> {NETWORKS[network]?.label ?? network}
    </span>
  );
}
