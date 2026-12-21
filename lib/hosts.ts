// Three faces of one deployment, told apart by host name:
//   longtokit.xyz       landing page (marketing, links into the app)
//   app.longtokit.xyz   the app (sidebar, token pages, challenges, sign-in)
//   api.longtokit.xyz   the API for agents (same routes as /api/*, plus a short form without /api)
// Any other host (localhost, *.vercel.app previews) serves everything as before, with the landing page at /landing.
// Pure functions: used by proxy.ts, the pages and the tests.

const clean = (v?: string) => (v ?? "").replace(/\s+#.*$/, "").trim().replace(/\/$/, "");

/** The bare domain, e.g. "longtokit.xyz". Empty: no host routing (one site, as before). */
export const rootDomain = () => clean(process.env.NEXT_PUBLIC_ROOT_DOMAIN).replace(/^https?:\/\//, "").toLowerCase();

export const urls = () => {
  const root = rootDomain();
  return {
    landing: clean(process.env.NEXT_PUBLIC_LANDING_URL) || (root ? `https://${root}` : ""),
    app: clean(process.env.NEXT_PUBLIC_SITE_URL) || (root ? `https://app.${root}` : ""),
    api: clean(process.env.NEXT_PUBLIC_API_URL) || (root ? `https://api.${root}` : ""),
  };
};

/** Absolute link into the app from the landing page (relative when there is no app host). */
export const appHref = (path = "/") => `${urls().app}${path}`;

export type Site = "landing" | "www" | "app" | "api" | "any";

export function siteOf(host: string, root: string): Site {
  const h = host.split(":")[0].toLowerCase();
  if (!root) return "any";
  if (h === root) return "landing";
  if (h === `www.${root}`) return "www";
  if (h === `app.${root}`) return "app";
  if (h === `api.${root}`) return "api";
  return "any";
}

export type Route = { kind: "next" } | { kind: "rewrite"; path: string } | { kind: "redirect"; url: string; status: 301 | 308 };

/** Paths every host serves as they are: framework files, icons, discovery files. */
const SHARED = /^\/(_next\/|_vercel\/|favicon\.ico$|icon\.svg$|apple-icon\.png$|robots\.txt$|sitemap\.xml$|skill\.md$|\.well-known\/|landing\/)/;
/** Pages the landing host serves itself; every other page lives on the app host. */
const LANDING_OWN = /^\/(landing$|api(\/|$)|pitch$)/;

export function route(site: Site, path: string, search: string, root: string): Route {
  if (site === "any") return { kind: "next" };
  if (site === "www") return { kind: "redirect", url: `https://${root}${path}${search}`, status: 308 };
  if (SHARED.test(path)) return { kind: "next" };
  if (site === "landing") {
    if (path === "/") return { kind: "rewrite", path: "/landing" };
    if (path === "/landing") return { kind: "redirect", url: `https://${root}/${search}`, status: 308 };
    if (LANDING_OWN.test(path)) return { kind: "next" };
    return { kind: "redirect", url: `https://app.${root}${path}${search}`, status: 308 };
  }
  if (site === "app") {
    if (path === "/landing") return { kind: "redirect", url: `https://${root}/${search}`, status: 308 };
    return { kind: "next" };
  }
  // api host: /api/... as is, and the short form /risk/... → /api/risk/...; "/" is the API index
  if (path === "/" || path === "") return { kind: "rewrite", path: "/api" };
  if (path.startsWith("/api/") || path === "/api") return { kind: "next" };
  return { kind: "rewrite", path: `/api${path}` };
}
