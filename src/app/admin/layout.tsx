import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { StaffApp } from "@/components/admin/StaffApp";

// Staff area: patients and saved reports, behind a sign-in. Every page is drawn
// in the browser from the staff API (/api, see server/README.md). Never indexed
// and not in the sitemap.
export const metadata: Metadata = {
  title: { default: "Staff area", template: "%s — Aawaz staff" },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense>
      <StaffApp>{children}</StaffApp>
    </Suspense>
  );
}
