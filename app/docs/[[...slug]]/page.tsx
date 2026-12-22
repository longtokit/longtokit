import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CopyPage, Toc } from "@/components/docs/page-tools";
import { DOCS_FLAT } from "@/lib/docs/nav";
import { getDoc } from "@/lib/docs/site";
import { docsHref } from "@/lib/hosts";

export const dynamicParams = false;

export function generateStaticParams() {
  return DOCS_FLAT.map((d) => ({ slug: d.slug ? [d.slug] : [] }));
}

type Props = { params: Promise<{ slug?: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const doc = getDoc((slug ?? []).join("/"));
  if (!doc) return {};
  return { title: doc.slug ? doc.title : { absolute: "LongToKit Docs" }, description: doc.description, alternates: { canonical: docsHref(doc.slug) } };
}

export default async function DocPage({ params }: Props) {
  const { slug } = await params;
  const doc = getDoc((slug ?? []).join("/"));
  if (!doc) notFound();
  return (
    <div className="dk-page">
      <article className="dk-article">
        {doc.slug === "" && (
          <div className="dk-hero">
            <img src="/docs-assets/hero.svg" alt="LongToKit: ask before you buy" />
          </div>
        )}
        <div className="dk-eyebrow">{doc.section}</div>
        <div className="dk-title-row">
          <h1>{doc.title}</h1>
          <CopyPage markdown={doc.body} title={doc.title} />
        </div>
        {doc.description && <p className="dk-lead">{doc.description}</p>}
        <div className="dk-prose" dangerouslySetInnerHTML={{ __html: doc.html }} />
        <div className="dk-pager">
          {doc.prev ? (
            <Link href={docsHref(doc.prev.slug)} className="dk-pager-link">
              <span className="dk-pager-dir"><ChevronLeft size={15} /> Previous</span>
              <span className="dk-pager-title">{doc.prev.title}</span>
            </Link>
          ) : <span />}
          {doc.next ? (
            <Link href={docsHref(doc.next.slug)} className="dk-pager-link next">
              <span className="dk-pager-dir">Next <ChevronRight size={15} /></span>
              <span className="dk-pager-title">{doc.next.title}</span>
            </Link>
          ) : <span />}
        </div>
        <footer className="dk-foot">
          <span>© 2026 LongToKit · Data provided by <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko</a></span>
          <span><a href="mailto:use@longtokit.xyz">use@longtokit.xyz</a> · <a href="https://x.com/longtokit" target="_blank" rel="noreferrer">X @longtokit</a></span>
        </footer>
      </article>
      <aside className="dk-aside"><Toc items={doc.toc} /></aside>
    </div>
  );
}
