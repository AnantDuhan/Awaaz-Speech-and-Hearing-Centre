import type { ReactNode } from "react";
import { PageIntro } from "@/components/PageIntro";
import ui from "@/styles/ui.module.css";
import styles from "./LegalPage.module.css";

const LAST_UPDATED = "24 December 2026";

export function LegalPage({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main>
      <PageIntro
        crumbs={[{ label: "Home", href: "/" }, { label: title }]}
        eyebrow="Aawaz Speech & Hearing Centre"
        title={title}
      >
        <p>{description}</p>
      </PageIntro>
      <section className={`${ui.section} ${ui.tinted}`} aria-label={title}>
        <div className={ui.container}>
          <article className={styles.document}>
            <p className={styles.updated}>Last updated: {LAST_UPDATED}</p>
            {children}
          </article>
        </div>
      </section>
    </main>
  );
}
