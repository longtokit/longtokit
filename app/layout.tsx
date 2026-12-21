import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Providers } from "./providers";
import { Shell } from "@/components/ui";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "https://longtokit.xyz");

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: "LongToKit · safety rails for AI agents on long-tail tokens",
  description: "CoinGecko onchain data verified and enforced with Chainlink CRE, Data Feeds, VRF and x402.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <Shell>{children}</Shell>
        </Providers>
      </body>
    </html>
  );
}
