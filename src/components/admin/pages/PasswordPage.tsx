"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/staffApi";
import { useStaff } from "../StaffApp";
import { BackLink, ErrorNotice, Field } from "../ui";
import styles from "../admin.module.css";

export function PasswordPage({ returnHref = "/admin" }: { returnHref?: string } = {}) {
  const { user, setUser } = useStaff();
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const temporary = user.mustChangePassword;
  const mismatch = confirm !== "" && confirm !== next;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (next.length < 10 || next !== confirm) return;
    setBusy(true);
    setError(null);
    try {
      await api.auth.changePassword(current, next);
      const { user: updated } = await api.auth.me();
      setUser(updated);
      router.replace(returnHref);
    } catch (problem) {
      setError(problem);
      setBusy(false);
    }
  };

  return (
    <main className={styles.signIn}>
      <section className={styles.signInPanel}>
        <form className={styles.signInCard} onSubmit={submit} style={{ maxWidth: 460 }}>
          {temporary ? null : <BackLink href={returnHref}>{returnHref === "/admin" ? "Dashboard" : "Hearing report tool"}</BackLink>}
          <div className={styles.titleBlock}>
            <h1 className={styles.title} style={{ fontSize: 30 }}>
              {temporary ? "Choose your own password" : "Change password"}
            </h1>
            <p className={styles.cardNote}>
              {temporary
                ? `Welcome, ${user.name}. The password you were given is temporary: choose one only you know.`
                : "Other devices signed in as you will be signed out."}
            </p>
          </div>
          <ErrorNotice error={error} />
          <Field label={temporary ? "Temporary password" : "Current password"} htmlFor="current">
            <input id="current" type="password" autoComplete="current-password" required className={styles.input} value={current} onChange={(event) => setCurrent(event.target.value)} />
          </Field>
          <Field label="New password" htmlFor="next" hint="At least 10 characters. A short sentence is easy to remember.">
            <input id="next" type="password" autoComplete="new-password" required minLength={10} className={styles.input} value={next} onChange={(event) => setNext(event.target.value)} />
          </Field>
          <Field label="New password again" htmlFor="confirm" error={mismatch ? "The two new passwords don't match." : undefined}>
            <input id="confirm" type="password" autoComplete="new-password" required className={styles.input} aria-invalid={mismatch} value={confirm} onChange={(event) => setConfirm(event.target.value)} />
          </Field>
          <button type="submit" className={styles.btn} disabled={busy || next.length < 10 || next !== confirm}>
            {busy ? "Saving…" : "Save new password"}
          </button>
        </form>
      </section>
    </main>
  );
}
