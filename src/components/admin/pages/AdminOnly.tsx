"use client";

import type { ReactNode } from "react";
import { useStaff } from "../StaffApp";
import styles from "../admin.module.css";

/** Pages for admins. The API refuses everyone else anyway; this just says so kindly. */
export function AdminOnly({ children }: { children: ReactNode }) {
  const { user } = useStaff();
  if (user.role === "admin") return <>{children}</>;
  return (
    <div className={`${styles.notice} ${styles.noticeWarn}`} role="alert">
      Only admins can open this page. Ask the clinic admin if you need something changed here.
    </div>
  );
}
