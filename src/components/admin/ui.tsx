"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { api, ApiError, type Branch, type ReportStatus, type Role } from "@/lib/staffApi";
import { ROLE_LABEL } from "./format";
import { Icon } from "./icons";
import styles from "./admin.module.css";

/**
 * Loads data, again whenever `deps` change (simple values: ids, filters, page
 * numbers). `reload` fetches it again, e.g. after a save.
 */
export function useLoad<T>(load: () => Promise<T>, deps: (string | number | boolean | undefined | null)[]) {
  const key = JSON.stringify(deps);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ key?: string; version?: number; data?: T; error?: unknown }>({});
  useEffect(() => {
    let cancelled = false;
    load().then(
      (data) => {
        if (!cancelled) setResult({ key, version, data });
      },
      (error: unknown) => {
        if (!cancelled) setResult({ key, version, error });
      },
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `load` is new on every render; `deps` (as `key`) say when to run it
  }, [key, version]);
  const same = result.key === key;
  const loading = !same || result.version !== version;
  return {
    // While reloading the same thing, keep showing what's there; never another record's data.
    data: same ? result.data : undefined,
    error: loading ? undefined : result.error,
    loading,
    reload: () => setVersion((v) => v + 1),
  };
}

/** A value that settles `delay` ms after it stops changing (search boxes). */
export function useDebounced<T>(value: T, delay = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

export function ErrorNotice({ error, title }: { error: unknown; title?: string }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : "Something went wrong.";
  const issues = error instanceof ApiError ? error.issues : [];
  return (
    <div className={`${styles.notice} ${styles.noticeError}`} role="alert">
      {title ? <strong>{title} </strong> : null}
      {message}
      {issues.length ? (
        <ul className={styles.issues}>
          {issues.map((issue) => (
            <li key={`${issue.path}-${issue.message}`}>{issue.message}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function Loading({ what = "Loading…" }: { what?: string }) {
  return <p className={styles.muted}>{what}</p>;
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={styles.back}>
      <Icon name="back" size={16} />
      {children}
    </Link>
  );
}

export function StatusChip({ status }: { status: ReportStatus }) {
  return status === "final" ? (
    <span className={`${styles.chip} ${styles.chipFinal}`}>Final</span>
  ) : (
    <span className={`${styles.chip} ${styles.chipDraft}`}>Draft</span>
  );
}

const ROLE_CHIP: Record<Role, string> = {
  admin: styles.chipAdmin,
  audiologist: styles.chipAudiologist,
  frontdesk: styles.chipFrontdesk,
};
export function RoleChip({ role }: { role: Role }) {
  return <span className={`${styles.chip} ${ROLE_CHIP[role]}`}>{ROLE_LABEL[role]}</span>;
}

export function Pager({
  page,
  pageSize,
  total,
  onPage,
  noun,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
  noun: string;
}) {
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  const word = total === 1 ? noun.replace(/ies$/, "y").replace(/s$/, "") : noun;
  return (
    <nav className={styles.pagination} aria-label="Pages">
      <span>
        {total === 0 ? `No ${noun}` : `Showing ${first}–${last} of ${total.toLocaleString("en-IN")} ${word}`}
      </span>
      <span className={styles.actions}>
        <button type="button" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`} disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </button>
        <button type="button" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`} disabled={last >= total} onClick={() => onPage(page + 1)}>
          Next
        </button>
      </span>
    </nav>
  );
}

/** Branches, loaded once per page. */
export function useBranches() {
  return useLoad(() => api.branches.list().then((result) => result.items), []);
}

export function BranchSelect({
  id,
  value,
  onChange,
  branches,
  allLabel,
  required = false,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  branches: Branch[] | undefined;
  /** Adds a first option meaning "any branch" or "none". */
  allLabel?: string;
  required?: boolean;
}) {
  return (
    <select id={id} className={styles.input} value={value} onChange={(event) => onChange(event.target.value)} required={required}>
      {allLabel !== undefined ? <option value="">{allLabel}</option> : null}
      {required && allLabel === undefined ? <option value="" disabled>Choose a branch</option> : null}
      {(branches ?? []).map((branch) => (
        <option key={branch.id} value={branch.id} disabled={!branch.active && branch.id !== value}>
          {branch.name}
          {branch.active ? "" : " (closed)"}
        </option>
      ))}
    </select>
  );
}

/** A labelled form control. `error` shows under it. */
export function Field({
  label,
  htmlFor,
  hint,
  error,
  optional,
  required,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={styles.field}>
      <label htmlFor={htmlFor} className={styles.label}>
        {label}
        {required ? <span className={styles.required}> *</span> : null}
        {optional ? <span className={styles.optional}> (optional)</span> : null}
      </label>
      {children}
      {error ? <span className={styles.fieldError}>{error}</span> : hint ? <span className={styles.hint}>{hint}</span> : null}
    </div>
  );
}

/** Field-level messages from a 400 answer, keyed by the field's path ("guardianName"). */
export function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError)) return {};
  return Object.fromEntries(error.issues.map((issue) => [issue.path, issue.message]));
}
