"use client";
// Docs chrome: top bar, sidebar (with the current page lit), mobile menu and the ⌘K search dialog.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BookOpen, Menu, Search, X } from "lucide-react";
import type { SearchEntry } from "@/lib/docs/site";

const current = (path: string) => path.replace(/^\/docs(?=\/|$)/, "").replace(/^\/+|\/+$/g, "");

export type NavSection = { title: string; items: { slug: string; title: string; href: string }[] };

export function DocsShell({ nav, index, links, children }: { nav: NavSection[]; index: SearchEntry[]; links: { app: string; api: string; home: string; docs: string }; children: ReactNode }) {
  const path = current(usePathname() ?? "/");
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);

  useEffect(() => setMenu(false), [path]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch((s) => !s);
      } else if (e.key === "/" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // copy buttons on code blocks (rendered as HTML by the server)
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-copy]");
      if (!b) return;
      const code = b.closest(".dk-code")?.querySelector("code")?.textContent ?? "";
      navigator.clipboard?.writeText(code).then(() => {
        b.textContent = "Copied";
        setTimeout(() => (b.textContent = "Copy"), 1400);
      });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return (
    <div className="dk">
      <header className="dk-top">
        <button className="dk-menu" onClick={() => setMenu((m) => !m)} aria-label="Menu">{menu ? <X size={20} /> : <Menu size={20} />}</button>
        <Link href={links.docs} className="dk-brand">
          <span className="dk-mark" aria-hidden>
            <svg viewBox="0 0 26 26" width="22" height="22"><path d="M6.5 8.5C14 8.5 12 17.5 19.5 17.5" stroke="white" strokeWidth="2.4" fill="none" strokeLinecap="round" /><circle cx="6.5" cy="8.5" r="1.9" fill="white" /><circle cx="19.5" cy="17.5" r="1.9" fill="white" /></svg>
          </span>
          <span>LongTo<b>Kit</b> <span className="dk-brand-sub">Docs</span></span>
        </Link>
        <div className="dk-top-links">
          <a href={links.home}>Website</a>
          <a href={links.app}>App</a>
          <a href={links.api}>API</a>
          <a href="https://github.com/longtokit/longtokit" target="_blank" rel="noreferrer">GitHub</a>
        </div>
        <button className="dk-search-btn" onClick={() => setSearch(true)}>
          <Search size={17} />
          <span>Ask or search…</span>
          <kbd>⌘</kbd><kbd>K</kbd>
        </button>
      </header>

      <div className="dk-body">
        <aside className={`dk-side${menu ? " open" : ""}`}>
          <nav>
            {nav.map((s) => (
              <div className="dk-side-group" key={s.title}>
                <div className="dk-side-title">{s.title}</div>
                {s.items.map((it) => (
                  <Link key={it.slug} href={it.href} className={`dk-side-link${path === it.slug ? " active" : ""}`}>{it.title}</Link>
                ))}
              </div>
            ))}
          </nav>
          <div className="dk-side-foot">
            <BookOpen size={15} /> Data provided by <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko</a>
          </div>
        </aside>
        {menu && <div className="dk-backdrop" onClick={() => setMenu(false)} />}
        <div className="dk-main">{children}</div>
      </div>

      {search && <SearchDialog index={index} onClose={() => setSearch(false)} />}
    </div>
  );
}

function SearchDialog({ index, onClose }: { index: SearchEntry[]; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  const results = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return index.slice(0, 8).map((e) => ({ e, href: e.href, label: e.title, sub: e.section, snippet: "" }));
    const out: { e: SearchEntry; href: string; label: string; sub: string; snippet: string; score: number }[] = [];
    for (const e of index) {
      const title = e.title.toLowerCase();
      const text = e.text.toLowerCase();
      if (!words.every((w) => title.includes(w) || text.includes(w) || e.headings.some((h) => h.text.toLowerCase().includes(w)))) continue;
      let score = words.reduce((n, w) => n + (title.includes(w) ? 10 : 0) + (text.includes(w) ? 1 : 0), 0);
      const pos = text.indexOf(words[0]);
      const snippet = pos >= 0 ? `${pos > 40 ? "…" : ""}${e.text.slice(Math.max(0, pos - 40), pos + 90)}…` : "";
      out.push({ e, href: e.href, label: e.title, sub: e.section, snippet, score });
      for (const h of e.headings) {
        if (words.every((w) => h.text.toLowerCase().includes(w))) out.push({ e, href: `${e.href}#${h.id}`, label: h.text, sub: e.title, snippet: "", score: score + 5 });
      }
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 12);
  }, [q, index]);

  useEffect(() => setSel(0), [q]);
  const go = (href: string) => {
    onClose();
    window.location.href = href;
  };

  return (
    <div className="dk-dialog-wrap" onClick={onClose}>
      <div className="dk-dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Search the docs">
        <div className="dk-dialog-input">
          <Search size={18} />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search the docs: x402, Agent Arena, freeze authority…"
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, results.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
              if (e.key === "Enter" && results[sel]) go(results[sel].href);
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="dk-results">
          {results.length === 0 && <div className="dk-empty">No results for “{q}”.</div>}
          {results.map((r, k) => (
            <a key={r.href + k} href={r.href} className={`dk-result${k === sel ? " sel" : ""}`} onMouseEnter={() => setSel(k)} onClick={(e) => { e.preventDefault(); go(r.href); }}>
              <div className="dk-result-title">{r.label}</div>
              <div className="dk-result-sub">{r.sub}{r.snippet ? ` · ${r.snippet}` : ""}</div>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
