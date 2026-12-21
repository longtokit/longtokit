import { normAddr } from "@/core/networks";
import type { Metadata } from "next";
import { analyze } from "@/lib/server/data";
import { decisionOf } from "@/lib/verdict";
import TokenView from "./view";

type Params = { params: Promise<{ network: string; address: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { network, address } = await params;
  try {
    const a = await analyze(network, normAddr(network, address));
    const d = decisionOf(a);
    const title = `${a.snapshot.symbol}: ${d.buy ? "Safe to trade" : "Do not trade"} · risk ${a.risk.score}/100 · LongToKit`;
    const description = d.buy
      ? `${a.snapshot.symbol} passes LongToKit's checks (CoinGecko onchain data, Chainlink price cross-check).`
      : `${a.snapshot.symbol} is flagged: ${a.risk.flagNames.slice(0, 3).join(", ") || "price paths diverge"}. Checked with CoinGecko onchain data and Chainlink.`;
    return { title, description, openGraph: { title, description }, twitter: { card: "summary_large_image", title, description } };
  } catch {
    return { title: "Token check · LongToKit" };
  }
}

export default async function TokenPage({ params }: Params) {
  const { network, address } = await params;
  return <TokenView network={network} address={normAddr(network, address)} />;
}
