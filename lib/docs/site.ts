// Docs helpers shared by the server pages: link resolving, page lookup, search index.
import { appHref, docsHref, urls } from "@/lib/hosts";
import { DOC_PAGES } from "./content.generated";
import { plainText, renderMarkdown, type LinkResolver } from "./markdown";
import { DOCS_FLAT, fileOf } from "./nav";

export const resolveLink: LinkResolver = (href) => {
  if (href.startsWith("doc:")) {
    const [slug, hash] = href.slice(4).split("#");
    return { href: `${docsHref(slug === "welcome" ? "" : slug)}${hash ? `#${hash}` : ""}`, external: false };
  }
  if (href.startsWith("app:")) {
    const p = href.slice(4) || "/";
    const base = urls().app;
    return { href: base ? `${base}${p}` : p, external: !!base };
  }
  if (href.startsWith("api:")) {
    const p = href.slice(4) || "/";
    return { href: `${urls().api || "https://api.longtokit.xyz"}${p}`, external: true };
  }
  return { href, external: /^https?:\/\//.test(href) };
};

export function getDoc(slug: string) {
  const page = DOC_PAGES[fileOf(slug)];
  if (!page) return null;
  const idx = DOCS_FLAT.findIndex((d) => d.slug === slug);
  if (idx < 0) return null;
  const { html, toc } = renderMarkdown(page.body, resolveLink);
  return {
    ...page,
    slug,
    section: DOCS_FLAT[idx].section,
    html,
    toc,
    prev: idx > 0 ? DOCS_FLAT[idx - 1] : null,
    next: idx < DOCS_FLAT.length - 1 ? DOCS_FLAT[idx + 1] : null,
  };
}

export type SearchEntry = { slug: string; href: string; title: string; section: string; headings: { id: string; text: string }[]; text: string };

export function searchIndex(): SearchEntry[] {
  return DOCS_FLAT.map((d) => {
    const page = DOC_PAGES[fileOf(d.slug)];
    const { toc } = renderMarkdown(page.body, resolveLink);
    return {
      slug: d.slug,
      href: docsHref(d.slug),
      title: d.title,
      section: d.section,
      headings: toc.map((t) => ({ id: t.id, text: t.text })),
      text: `${page.description} ${plainText(page.body)}`.slice(0, 2400),
    };
  });
}
