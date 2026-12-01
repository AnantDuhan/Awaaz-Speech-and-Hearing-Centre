"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { anniversary, isCelebrating, yearsOpen } from "@/content/anniversary";
import ui from "@/styles/ui.module.css";
import styles from "./Anniversary.module.css";

// Remembered in this browser only, so each visitor sees the card once.
const SEEN_KEY = `aawaz-anniversary-${anniversary.celebrateFrom}`;

function seenBefore() {
  try {
    return window.localStorage.getItem(SEEN_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * Celebration card in the corner of the home page: shown once per visitor while
 * celebrating, never blocks the page, closes with ×. Rendered in the browser only.
 */
export function AnniversaryCard() {
  const [open, setOpen] = useState(() => isCelebrating() && !seenBefore());
  const years = yearsOpen();

  useEffect(() => {
    if (!open) return;
    try {
      window.localStorage.setItem(SEEN_KEY, "seen");
    } catch {
      // Private mode or storage blocked: the card simply shows again next time.
    }
  }, [open]);

  if (!open) return null;
  return (
    <aside className={styles.card} aria-labelledby="anniversary-card-title">
      <button type="button" className={styles.cardClose} aria-label="Close" onClick={() => setOpen(false)}>
        ×
      </button>
      <div className={styles.cardTop} aria-hidden="true">
        <span className={`${styles.confetti} ${styles.c1}`} />
        <span className={`${styles.confetti} ${styles.c2}`} />
        <span className={`${styles.confetti} ${styles.c3}`} />
        <span className={`${styles.confetti} ${styles.c4}`} />
        <b>{years}</b>
        <span className={styles.cardYears}>YEARS</span>
      </div>
      <div className={styles.cardBody}>
        <h2 id="anniversary-card-title" className={styles.cardTitle}>
          We&apos;ve completed {years} years!
        </h2>
        <p className={styles.cardText}>
          Thank you for trusting us with your family&apos;s speech and hearing care since {anniversary.openedYear}.
        </p>
        <Link
          href="/#contact"
          className={`${ui.btn} ${ui.btnSmall} ${ui.btnHighlight} ${styles.cardCta}`}
          onClick={() => setOpen(false)}
        >
          Book a visit
        </Link>
      </div>
    </aside>
  );
}
