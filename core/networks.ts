/**
 * Networks LongToKit can analyse with CoinGecko onchain data.
 * EVM addresses are hex and case-insensitive (we store them lowercase);
 * Solana mints are base58 and CASE-SENSITIVE (never lowercase them).
 */
export type Family = "evm" | "solana";
export type NetworkInfo = { id: string; label: string; family: Family; native: string; explorerToken: string; explorerAddress: string };

export const NETWORKS: Record<string, NetworkInfo> = {
  base: { id: "base", label: "Base", family: "evm", native: "ETH", explorerToken: "https://basescan.org/token/", explorerAddress: "https://basescan.org/address/" },
  solana: { id: "solana", label: "Solana", family: "solana", native: "SOL", explorerToken: "https://solscan.io/token/", explorerAddress: "https://solscan.io/account/" },
  eth: { id: "eth", label: "Ethereum", family: "evm", native: "ETH", explorerToken: "https://etherscan.io/token/", explorerAddress: "https://etherscan.io/address/" },
  arbitrum: { id: "arbitrum", label: "Arbitrum", family: "evm", native: "ETH", explorerToken: "https://arbiscan.io/token/", explorerAddress: "https://arbiscan.io/address/" },
  polygon_pos: { id: "polygon_pos", label: "Polygon", family: "evm", native: "POL", explorerToken: "https://polygonscan.com/token/", explorerAddress: "https://polygonscan.com/address/" },
};

/** Networks shown in the UI network switcher. */
export const UI_NETWORKS = ["base", "solana"] as const;
export type UiNetwork = (typeof UI_NETWORKS)[number];

const EVM_RE = /^0x[0-9a-fA-F]{40}$/;
const SOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export const familyOf = (network: string): Family => NETWORKS[network]?.family ?? (network === "solana" ? "solana" : "evm");
export const isEvm = (network: string) => familyOf(network) === "evm";
export const networkLabel = (network: string) => NETWORKS[network]?.label ?? network;

/** Canonical form used as a key everywhere (lowercase for EVM, untouched for Solana). */
export function normAddr(network: string, address: string): string {
  const a = (address ?? "").trim();
  return isEvm(network) ? a.toLowerCase() : a;
}

export function isTokenAddress(network: string, address: string): boolean {
  const a = (address ?? "").trim();
  return isEvm(network) ? EVM_RE.test(a) : SOL_RE.test(a);
}

/** Guess the network of a pasted address: 0x… → base, base58 → solana. */
export function guessNetwork(address: string): UiNetwork | null {
  const a = (address ?? "").trim();
  if (EVM_RE.test(a)) return "base";
  if (SOL_RE.test(a)) return "solana";
  return null;
}

/** Parse "solana:Mint…", "base:0x…" or a bare address. */
export function parseTokenRef(input: string, fallback: string = "base"): { network: string; address: string } | null {
  const raw = (input ?? "").trim();
  const m = raw.match(/^([a-z_]+):(.+)$/);
  const network = m ? m[1] : guessNetwork(raw) ?? fallback;
  const address = (m ? m[2] : raw).trim();
  if (!isTokenAddress(network, address)) return null;
  return { network, address: normAddr(network, address) };
}

export const tokenExplorer = (network: string, address: string) => (NETWORKS[network]?.explorerToken ?? "https://www.geckoterminal.com/") + address;
export const shortAddr = (a: string, n = 6) => (a.length > n + 6 ? `${a.slice(0, n)}…${a.slice(-4)}` : a);
