"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { anniversary, isCelebrating } from "@/content/anniversary";
import ui from "@/styles/ui.module.css";
import styles from "./Anniversary.module.css";

const noSubscription = () => () => {};

/**
 * Thin strip above the menu while celebrating. `visibleAtBuild` is decided when
 * the page is built; the browser then re-checks today's date, so the strip
 * disappears after the celebration even without a new deploy.
 */
export function AnniversaryRibbon({ years, visibleAtBuild }: { years: number; visibleAtBuild: boolean }) {
  const pathname = usePathname();
  const celebrating = useSyncExternalStore(noSubscription, () => isCelebrating(), () => visibleAtBuild);
  if (!celebrating || pathname?.startsWith("/tools")) return null;

  return (
    <div className={styles.ribbon} role="note">
      <p className={`${ui.container} ${styles.ribbonInner}`}>
        <span className={styles.ribbonLong}>
          <strong>Celebrating {years} years!</strong> Helping families in Kashipur hear and speak since{" "}
          {anniversary.openedYear}. Thank you for your trust.
        </span>
        <span className={styles.ribbonShort}>
          <strong>Celebrating {years} years</strong> · since {anniversary.openedYear}
        </span>
        <Link href="/#contact" className={styles.ribbonLink}>
          Book a visit
        </Link>
      </p>
    </div>
  );
}
