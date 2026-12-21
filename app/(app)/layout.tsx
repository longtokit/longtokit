import type { ReactNode } from "react";
import { Shell } from "@/components/ui";

// Every app page (app.longtokit.xyz) sits in the sidebar shell; the landing page (longtokit.xyz) does not.
export default function AppLayout({ children }: { children: ReactNode }) {
  return <Shell>{children}</Shell>;
}
