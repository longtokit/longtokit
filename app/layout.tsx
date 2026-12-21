import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Providers } from "./providers";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "https://app.longtokit.xyz");

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: "LongToKit · pre-trade safety for AI agents on Solana",
  description: "SAFE, CAUTION or BLOCK before an AI agent buys a long-tail token, built on CoinGecko onchain data and Solana. MCP, SDK and x402 pay-per-call.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  );
}
