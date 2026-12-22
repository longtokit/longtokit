// A small Markdown renderer for the docs (our own content only): headings, paragraphs, lists, tables, code blocks,
// block quotes with [!NOTE] / [!TIP] / [!WARNING] callouts, and inline code, bold, italic and links.
// Link targets: "doc:slug#anchor" → a docs page, "app:/path" → the app, "api:/path" → the API, anything else as is.
// Pure: no I/O, used by the docs pages and the tests.

export type TocItem = { id: string; text: string; level: 2 | 3 };
export type LinkResolver = (href: string) => { href: string; external: boolean };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const slugify = (s: string) =>
  s.toLowerCase().replace(/<[^>]+>/g, "").replace(/`/g, "").replace(/&[a-z]+;/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "section";

/** Inline Markdown → HTML. Code spans are cut out first so nothing inside them is formatted. */
export function inline(src: string, link: LinkResolver): string {
  const codes: string[] = [];
  let s = src.replace(/`([^`]+)`/g, (_m, c: string) => `\u0000${codes.push(`<code>${esc(c)}</code>`) - 1}\u0000`);
  s = esc(s);
  // bare app:/ and api:/ references (outside links) become links too
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, text: string, href: string) => {
    const r = link(href.replace(/&amp;/g, "&"));
    const attrs = r.external ? ' target="_blank" rel="noreferrer"' : "";
    return `<a href="${esc(r.href)}"${attrs}>${text}</a>`;
  });
  s = s.replace(/(^|[\s(])((?:app|api):\/[^\s<),]*)/g, (_m, pre: string, ref: string) => {
    const r = link(ref);
    const label = r.href.replace(/^https?:\/\//, "");
    return `${pre}<a href="${esc(r.href)}"${r.external ? ' target="_blank" rel="noreferrer"' : ""}>${esc(label)}</a>`;
  });
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+[^\s<).,;:])/g, (_m, pre: string, url: string) => `${pre}<a href="${url}" target="_blank" rel="noreferrer">${url.replace(/^https?:\/\//, "")}</a>`);
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^\w*])\*([^*\s][^*]*)\*(?!\w)/g, "$1<em>$2</em>");
  s = s.replace(/(^|[^\w])_([^_\s][^_]*)_(?!\w)/g, "$1<em>$2</em>");
  return s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => codes[Number(i)]);
}

const isTableSep = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(l);
const cells = (l: string) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));

export function renderMarkdown(md: string, link: LinkResolver): { html: string; toc: TocItem[] } {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  const toc: TocItem[] = [];
  const used = new Map<string, number>();
  const idFor = (text: string) => {
    const base = slugify(text);
    const n = used.get(base) ?? 0;
    used.set(base, n + 1);
    return n ? `${base}-${n}` : base;
  };
  let i = 0;
  const para: string[] = [];
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(" "), link)}</p>`);
    para.length = 0;
  };

  while (i < lines.length) {
    const line = lines[i];

    // fenced code
    const fence = line.match(/^```\s*([\w-]*)\s*$/);
    if (fence) {
      flush();
      const lang = fence[1] || "text";
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) body.push(lines[i++]);
      i++;
      out.push(`<div class="dk-code"><div class="dk-code-head"><span>${esc(lang)}</span><button type="button" class="dk-copy-code" data-copy>Copy</button></div><pre><code class="lang-${esc(lang)}">${esc(body.join("\n"))}</code></pre></div>`);
      continue;
    }

    // headings
    const h = line.match(/^(#{1,4})\s+(.+?)\s*#*\s*$/);
    if (h) {
      flush();
      const level = Math.max(2, h[1].length) as 2 | 3 | 4;
      const text = h[2];
      const id = idFor(text);
      if (level <= 3) toc.push({ id, text: text.replace(/`/g, ""), level: level as 2 | 3 });
      out.push(`<h${level} id="${id}"><a class="dk-anchor" href="#${id}" aria-label="Link to this section">#</a>${inline(text, link)}</h${level}>`);
      i++;
      continue;
    }

    // horizontal rule
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) {
      flush();
      out.push("<hr />");
      i++;
      continue;
    }

    // table
    if (line.trim().startsWith("|") && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      flush();
      const head = cells(line);
      const align = cells(lines[i + 1]).map((c) => (c.endsWith(":") ? (c.startsWith(":") ? "center" : "right") : ""));
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(cells(lines[i++]));
      const td = (tag: "th" | "td", c: string, k: number) => `<${tag}${align[k] ? ` style="text-align:${align[k]}"` : ""}>${inline(c, link)}</${tag}>`;
      out.push(`<div class="dk-table"><table><thead><tr>${head.map((c, k) => td("th", c, k)).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, k) => td("td", c, k)).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }

    // block quote / callout
    if (/^>\s?/.test(line)) {
      flush();
      const body: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) body.push(lines[i++].replace(/^>\s?/, ""));
      const kind = body[0]?.match(/^\[!(NOTE|TIP|WARNING|IMPORTANT)\]\s*$/i);
      if (kind) body.shift();
      const inner = renderMarkdown(body.join("\n"), link).html;
      if (kind) {
        const k = kind[1].toLowerCase();
        const label = k === "warning" ? "Warning" : k === "tip" ? "Tip" : k === "important" ? "Important" : "Note";
        out.push(`<div class="dk-callout dk-callout-${k}"><div class="dk-callout-label">${label}</div>${inner}</div>`);
      } else out.push(`<blockquote>${inner}</blockquote>`);
      continue;
    }

    // lists (one level of nesting, by indentation)
    const li = line.match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
    if (li) {
      flush();
      const ordered = /\d/.test(li[2]);
      const items: { text: string[]; sub: string[] }[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
        if (m && m[1].length < 2) {
          items.push({ text: [m[3]], sub: [] });
          i++;
        } else if (items.length && (/^\s{2,}\S/.test(lines[i]) || (lines[i].trim() === "" && /^\s{2,}\S/.test(lines[i + 1] ?? "")))) {
          const cur = items[items.length - 1];
          const sub = lines[i].replace(/^\s{2,3}/, "");
          if (cur.sub.length || /^([-*]|\d+\.)\s|^```|^\|/.test(sub.trim()) || lines[i].trim() === "") cur.sub.push(sub);
          else cur.text.push(sub.trim());
          i++;
        } else break;
      }
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.map((it) => `<li>${inline(it.text.join(" "), link)}${it.sub.length ? renderMarkdown(it.sub.join("\n"), link).html : ""}</li>`).join("")}</${tag}>`);
      continue;
    }

    if (line.trim() === "") {
      flush();
      i++;
      continue;
    }
    para.push(line.trim());
    i++;
  }
  flush();
  return { html: out.join("\n"), toc };
}

/** Plain text of a page, for search. */
export function plainText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[`*_>#|]/g, " ")
    .replace(/\[!(NOTE|TIP|WARNING|IMPORTANT)\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
