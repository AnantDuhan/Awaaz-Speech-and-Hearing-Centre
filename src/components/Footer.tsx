import Link from "next/link";
import { formatHours, fullAddress, links, site } from "@/content/site";
import ui from "@/styles/ui.module.css";
import styles from "./Footer.module.css";

export function Footer() {
  // The site is built to static HTML, so this is the year of the last build.
  const year = new Date().getFullYear();

  return (
    <footer className={styles.footer}>
      <div className={`${ui.container} ${styles.inner}`}>
        <address className={styles.block}>
          <strong className={styles.name}>{site.name}</strong>
          <span>{fullAddress}</span>
          <span>
            <a href={links.call}>{site.phone.display}</a> ·{" "}
            <a href={links.email}>{site.email}</a>
          </span>
        </address>

        <div className={styles.block}>
          <strong className={styles.label}>Hours</strong>
          {site.hours.map((row) => (
            <span key={row.label}>
              {row.label}: {formatHours(row)}
            </span>
          ))}
        </div>

        <nav aria-label="Footer" className={styles.block}>
          <strong className={styles.label}>Explore</strong>
          <Link href="/services">All services</Link>
          <Link href="/checklist">Milestone checklist</Link>
          <Link href="/#faq">Questions</Link>
          <Link href="/privacy-policy">Privacy policy</Link>
          <Link href="/terms-and-conditions">Terms and conditions</Link>
        </nav>

        <p className={styles.copyright}>
          © {year} {site.name}
        </p>
      </div>
    </footer>
  );
}
