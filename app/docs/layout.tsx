import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./docs.css";
import { DocsShell } from "@/components/docs/shell";
import { DOCS_NAV } from "@/lib/docs/nav";
import { searchIndex } from "@/lib/docs/site";
import { docsHref, urls } from "@/lib/hosts";

const DOCS = urls().docs || "https://docs.longtokit.xyz";

export const metadata: Metadata = {
  metadataBase: new URL(DOCS),
  title: { default: "LongToKit Docs", template: "%s · LongToKit Docs" },
  description: "How to use LongToKit: pre-trade rug checks for Solana and Base, for AI agents and the people who run them.",
};

export default function DocsLayout({ children }: { children: ReactNode }) {
  const u = urls();
  const nav = DOCS_NAV.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i, href: docsHref(i.slug) })) }));
  return (
    <DocsShell
      nav={nav}
      index={searchIndex()}
      links={{ app: u.app || "/", api: u.api || "/api", home: u.landing || "/landing", docs: docsHref("") }}
    >
      {children}
    </DocsShell>
  );
}
