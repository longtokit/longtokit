"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Deployment } from "@/lib/actions";
import RAW_PUBLIC from "@/lib/deployment.json";
import { normalizeDeployment } from "@/lib/chain";

const PUBLIC_DEPLOYMENT = normalizeDeployment(RAW_PUBLIC as unknown);

/**
 * Which contracts the app talks to:
 *  1. a copy the visitor deployed themselves (kept in this browser), if they chose to
 *  2. otherwise the PUBLIC deployment shipped with the app (lib/deployment.json), shared by every visitor
 *  3. otherwise NEXT_PUBLIC_DEPLOYMENT
 */
const KEY = "longtail.deployment.sepolia.v1";
type Source = "own" | "public" | "none";
type Ctx = { deployment: Deployment | null; save: (d: Deployment | null) => void; source: Source; publicDeployment: Deployment | null };
const DeploymentCtx = createContext<Ctx>({ deployment: null, save: () => {}, source: "none", publicDeployment: null });

function shipped(): Deployment | null {
  if (PUBLIC_DEPLOYMENT && (PUBLIC_DEPLOYMENT as Deployment).LongToOracle) return PUBLIC_DEPLOYMENT as Deployment;
  try {
    return process.env.NEXT_PUBLIC_DEPLOYMENT ? normalizeDeployment(JSON.parse(process.env.NEXT_PUBLIC_DEPLOYMENT) as Deployment) : null;
  } catch {
    return null;
  }
}

export function DeploymentProvider({ children }: { children: ReactNode }) {
  const publicDeployment = shipped();
  const [deployment, setDeployment] = useState<Deployment | null>(publicDeployment);
  const [source, setSource] = useState<Source>(publicDeployment ? "public" : "none");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      const own = raw ? normalizeDeployment(JSON.parse(raw) as Deployment) : null;
      // a browser copy only wins if there is no public deployment, or the visitor deployed their own
      if (own && (!publicDeployment || (own as Deployment & { own?: boolean }).own)) {
        setDeployment(own);
        setSource("own");
      }
    } catch {
      /* storage unavailable */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = useCallback(
    (d: Deployment | null) => {
      if (!d) {
        try {
          localStorage.removeItem(KEY);
        } catch {
          /* ignore */
        }
        setDeployment(publicDeployment);
        setSource(publicDeployment ? "public" : "none");
        return;
      }
      const own = { ...d, own: true };
      setDeployment(own);
      setSource("own");
      try {
        localStorage.setItem(KEY, JSON.stringify(own));
      } catch {
        /* ignore */
      }
      // when running locally, also publish it for the shared build
      if (typeof window !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)) {
        fetch("/api/dev/deployment", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(d) }).catch(() => {});
      }
    },
    [publicDeployment],
  );

  return <DeploymentCtx.Provider value={{ deployment, save, source, publicDeployment }}>{children}</DeploymentCtx.Provider>;
}

export const useDeployment = () => useContext(DeploymentCtx);
