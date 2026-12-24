import type { Metadata } from "next";
import Link from "next/link";
import { Icon, type IconName } from "@/components/Icon";
import { OfflineStatusLoader } from "@/components/offline/OfflineStatusLoader";
import { PageIntro } from "@/components/PageIntro";
import ui from "@/styles/ui.module.css";
import styles from "./tools.module.css";

// Staff-only index: not linked from the public site, not in the sitemap,
// and never indexed, even after launch.
export const metadata: Metadata = {
  title: "Staff tools",
  robots: { index: false, follow: false },
  // Lets staff install the tools as an app (opens offline too).
  manifest: "/tools.webmanifest",
};

type Tool = {
  href: string;
  title: string;
  text: string;
  output: string;
  icon: IconName;
  tone: "yellow" | "coral" | "mint" | "sky";
};

const tools: Tool[] = [
  {
    href: "/tools/hearing-report",
    title: "Hearing test report",
    text: "Turn the audiometer's results into a one-page report with right and left audiograms, pure-tone averages, speech and tympanometry results, and findings.",
    output: "A4 PDF · print or share on WhatsApp",
    icon: "ear",
    tone: "yellow",
  },
];

export default function ToolsPage() {
  return (
    <main>
      <PageIntro
        crumbs={[{ label: "Home", href: "/" }, { label: "Staff tools" }]}
        eyebrow="For clinic staff"
        title="Staff tools"
      >
        <p>
          Tools for the clinic team. This page isn&apos;t linked from the public website, so bookmark
          it on the clinic computer.
        </p>
        <OfflineStatusLoader />
      </PageIntro>

      <section className={ui.section} aria-label="Tools">
        <div className={`${ui.container} ${styles.layout}`}>
          <ul className={styles.list}>
            {tools.map((tool) => (
              <li key={tool.href}>
                <Link href={tool.href} className={styles.card}>
                  <span className={`${styles.icon} ${ui.tone}`} data-tone={tool.tone}>
                    <Icon name={tool.icon} size={28} />
                  </span>
                  <span className={styles.body}>
                    <span className={styles.title}>{tool.title}</span>
                    <span className={styles.text}>{tool.text}</span>
                    <span className={styles.output}>{tool.output}</span>
                  </span>
                  <span className={styles.open}>
                    Open <span aria-hidden="true">→</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          <aside className={styles.notes} aria-labelledby="notes-title">
            <h2 id="notes-title">Good to know</h2>
            <ul>
              <li>
                <strong>Reports use clinic records.</strong> Sign in with your staff account to search
                patients and load or save reports. Access follows your role and branch assignment and
                is recorded.
              </li>
              <li>
                <strong>Downloads stay on this device.</strong> PDFs are generated in the browser. Keep
                patient reports in a private folder, not on a shared desktop.
              </li>
              <li>
                <strong>The server assigns report numbers.</strong> Finalized reports remain in the
                clinic records and can be reopened by authorized staff.
              </li>
            </ul>
          </aside>
        </div>
      </section>
    </main>
  );
}
