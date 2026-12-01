import { anniversary, yearsOpen } from "@/content/anniversary";
import { site } from "@/content/site";
import ui from "@/styles/ui.module.css";
import styles from "./Anniversary.module.css";

/** Home-page section under the hero. The number of years is worked out at build time. */
export function AnniversaryBand() {
  const years = yearsOpen();
  const towns = anniversary.towns;
  const townList = `${towns.slice(0, -1).join(", ")} and ${towns[towns.length - 1]}`;

  return (
    <section className={styles.band} aria-labelledby="anniversary-title">
      <div className={ui.container}>
        <div className={styles.bandCard}>
          <p className={styles.bandNumber} aria-hidden="true">
            <b>{years}</b>
            <span>YEARS</span>
          </p>
          <div className={styles.bandCopy}>
            <p className={styles.bandEyebrow}>
              {anniversary.openedYear} – {anniversary.openedYear + years}
            </p>
            <h2 id="anniversary-title" className={styles.bandTitle}>
              {years} years of helping families hear and speak
            </h2>
            <p className={styles.bandText}>
              Since {anniversary.openedLabel}, {site.name} has worked with children and adults across{" "}
              {townList}. Thank you to every family who has trusted us.
            </p>
            <ul className={styles.bandFacts}>
              <li className={ui.tone} data-tone="yellow">
                Since {anniversary.openedYear}
              </li>
              <li className={ui.tone} data-tone="mint">
                {towns.length} centres
              </li>
              <li className={ui.tone} data-tone="coral">
                Children and adults
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
