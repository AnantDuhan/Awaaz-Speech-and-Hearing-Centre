import type { Metadata } from "next";
import { Suspense } from "react";
import { PageIntro } from "@/components/PageIntro";
import { StaffHearingReport } from "@/components/admin/StaffHearingReport";
import ui from "@/styles/ui.module.css";

export const metadata: Metadata = {
  title: "Hearing test report",
  robots: { index: false, follow: false },
};

export default function HearingReportPage() {
  return (
    <main>
      <PageIntro
        crumbs={[
          { label: "Home", href: "/" },
          { label: "Staff tools", href: "/tools" },
          { label: "Hearing test report" },
        ]}
        eyebrow="For clinic staff"
        title="Hearing test report"
      >
        <p>Sign in with your staff account to find a patient and create or continue a report saved in the clinic records.</p>
      </PageIntro>
      <section className={ui.section} aria-label="Report form">
        <div className={ui.container}>
          <Suspense fallback={<p>Loading the report tool…</p>}>
            <StaffHearingReport />
          </Suspense>
        </div>
      </section>
    </main>
  );
}
