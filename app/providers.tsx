"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { createConfig, http, WagmiProvider } from "wagmi";
import { base, baseSepolia, sepolia } from "wagmi/chains";
import { injected } from "wagmi/connectors";
import { DeploymentProvider } from "@/components/deployment";
import { I18nProvider } from "@/components/i18n";

// NEXT_PUBLIC_DISABLE_MULTICALL=1 only for local test chains that lack Multicall3.
const sepoliaChain = process.env.NEXT_PUBLIC_DISABLE_MULTICALL ? { ...sepolia, contracts: {} } : sepolia;

export const wagmiConfig = createConfig({
  chains: [sepoliaChain as typeof sepolia, baseSepolia, base],
  connectors: [injected()],
  transports: {
    [sepolia.id]: http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com"),
    [baseSepolia.id]: http("https://sepolia.base.org"),
    // Base mainnet: only used by the Agent API "Base Mainnet" tab to sign a USDC payment (EIP-3009, no gas)
    [base.id]: http(process.env.NEXT_PUBLIC_BASE_RPC_URL || "https://mainnet.base.org"),
  },
  ssr: true,
});

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={qc}>
        <I18nProvider>
          <DeploymentProvider>{children}</DeploymentProvider>
        </I18nProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
