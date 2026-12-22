"use client";
// "On this page" with the current section lit, and the Copy page button.
import { useEffect, useState } from "react";
import { Check, Copy, ListTree } from "lucide-react";
import type { TocItem } from "@/lib/docs/markdown";

export function Toc({ items }: { items: TocItem[] }) {
  const [active, setActive] = useState(items[0]?.id ?? "");
  useEffect(() => {
    const els = items.map((t) => document.getElementById(t.id)).filter(Boolean) as HTMLElement[];
    const onScroll = () => {
      let cur = els[0]?.id ?? "";
      for (const el of els) if (el.getBoundingClientRect().top < 120) cur = el.id;
      setActive(cur);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [items]);
  if (!items.length) return null;
  return (
    <nav className="dk-toc" aria-label="On this page">
      <div className="dk-toc-title"><ListTree size={15} /> On this page</div>
      {items.map((t) => (
        <a key={t.id} href={`#${t.id}`} className={`dk-toc-link l${t.level}${active === t.id ? " active" : ""}`}>{t.text}</a>
      ))}
    </nav>
  );
}

export function CopyPage({ markdown, title }: { markdown: string; title: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="dk-copy-page"
      onClick={() => navigator.clipboard?.writeText(`# ${title}\n\n${markdown}`).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}
      title="Copy this page as Markdown"
    >
      {done ? <Check size={15} /> : <Copy size={15} />} {done ? "Copied" : "Copy"}
    </button>
  );
}
