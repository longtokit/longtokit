// Host routing: longtokit.xyz (landing) · app.longtokit.xyz (app) · api.longtokit.xyz (API) · docs.longtokit.xyz (docs). Rules: lib/hosts.ts.
// Without NEXT_PUBLIC_ROOT_DOMAIN (local dev, previews) nothing changes.
import { NextResponse, type NextRequest } from "next/server";
import { rootDomain, route, siteOf } from "@/lib/hosts";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, authorization, payment-signature, x-payment, x-longtokit-arena, x-longtokit-client",
  "access-control-expose-headers": "payment-required, payment-response, x-payment-response, retry-after",
  "access-control-max-age": "86400",
};

export function proxy(req: NextRequest) {
  const root = rootDomain();
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  const site = siteOf(host, root);
  if (site === "any") return NextResponse.next();
  if (site === "api" && req.method === "OPTIONS") return new NextResponse(null, { status: 204, headers: CORS });
  const r = route(site, req.nextUrl.pathname, req.nextUrl.search, root);
  let res: NextResponse;
  if (r.kind === "redirect") res = NextResponse.redirect(r.url, r.status);
  else if (r.kind === "rewrite") {
    const u = req.nextUrl.clone();
    u.pathname = r.path;
    res = NextResponse.rewrite(u);
  } else res = NextResponse.next();
  if (site === "api") for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v);
  return res;
}

export const config = {
  // skip static assets; everything else (pages, /api, /.well-known) goes through the host rules
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|jpg|jpeg|webp|svg|ico|woff2?|css|js|map)$).*)"],
};
