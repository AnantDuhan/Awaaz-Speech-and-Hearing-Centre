"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** The public site's menu, footer and buttons. The staff area (/admin) has its own. */
export function PublicOnly({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return pathname?.startsWith("/admin") ? null : <>{children}</>;
}
