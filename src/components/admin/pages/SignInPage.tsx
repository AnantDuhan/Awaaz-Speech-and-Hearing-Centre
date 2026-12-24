"use client";

import { useContext, useState, type FormEvent } from "react";
import { LOGO_IMAGE } from "@/components/Logo";
import { ApiError, api, type SessionUser } from "@/lib/staffApi";
import { SignInSetterContext } from "../StaffApp";
import { ErrorNotice } from "../ui";
import styles from "../admin.module.css";

export function SignInPage({ onSignedIn }: { onSignedIn?: (user: SessionUser) => void } = {}) {
  const contextualSignIn = useContext(SignInSetterContext);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { user } = await api.auth.login(email, password, mfaRequired ? mfaCode : undefined);
      const completeSignIn = onSignedIn ?? contextualSignIn;
      if (!completeSignIn) throw new Error("Sign-in is unavailable on this page.");
      completeSignIn(user);
    } catch (problem) {
      if (problem instanceof ApiError && problem.code === "mfa_required") {
        setMfaRequired(true);
        setError(null);
      } else {
        setError(problem);
      }
      setBusy(false);
    }
  };

  return (
    <main className={styles.signIn}>
      <section className={styles.signInBrand}>
        <div className={styles.brand}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a fixed, tiny image */}
          <img src={LOGO_IMAGE.src} alt="" style={{ width: 56, height: 56 }} />
          <span>
            <span className={styles.brandName} style={{ fontSize: 19 }}>
              Aawaz Speech &amp; Hearing Centre
            </span>
            <span className={styles.brandSub}>Staff area</span>
          </span>
        </div>
        <div>
          <h1 className={styles.signInHeadline}>
            Every hearing report, <mark>saved</mark> securely.
          </h1>
          <p className={styles.signInLede}>
            Find patient records, create hearing reports, and review their history. Access depends on your staff role and
            branch.
          </p>
        </div>
        <p style={{ position: "relative", zIndex: 1, fontSize: 14, color: "var(--on-navy-muted)" }}>
          Need an account? Ask the clinic admin.
        </p>
        <span aria-hidden="true" className={styles.blob} style={{ right: -70, bottom: -80, width: 260, height: 240, background: "var(--mint)", borderRadius: "var(--blob-1)" }} />
        <span aria-hidden="true" className={styles.blob} style={{ right: 150, bottom: -60, width: 120, height: 110, background: "var(--yellow)", borderRadius: "var(--blob-2)" }} />
        <span aria-hidden="true" className={styles.blob} style={{ right: 40, bottom: 150, width: 70, height: 64, background: "var(--sky)", borderRadius: "var(--blob-3)" }} />
      </section>

      <section className={styles.signInPanel}>
        <form className={styles.signInCard} onSubmit={submit}>
          <div className={styles.titleBlock}>
            <h2 className={styles.title} style={{ fontSize: 30 }}>
              Sign in
            </h2>
            <p className={styles.cardNote}>Use the email and password the clinic admin gave you.</p>
          </div>
          <ErrorNotice error={error} />
          <div className={styles.field}>
            <label htmlFor="email" className={styles.label}>
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              required
              className={styles.input}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <div className={styles.field}>
            <label htmlFor="password" className={styles.label}>
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              className={styles.input}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          {mfaRequired ? (
            <div className={styles.field}>
              <label htmlFor="mfa-code" className={styles.label}>
                Authenticator or recovery code
              </label>
              <input
                id="mfa-code"
                type="text"
                inputMode="text"
                autoComplete="one-time-code"
                required
                maxLength={32}
                className={styles.input}
                value={mfaCode}
                onChange={(event) => setMfaCode(event.target.value.replace(/\s/g, ""))}
              />
              <span className={styles.hint}>
                Use a fresh six-digit code from this account&apos;s authenticator or one unused recovery code. A TOTP code can only be used once;
                check that your device time is set automatically.
              </span>
            </div>
          ) : null}
          <button type="submit" className={styles.btn} disabled={busy} style={{ minHeight: 52, fontSize: 17 }}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
          <div className={styles.small} style={{ borderTop: "1px solid var(--border)", paddingTop: 14, display: "grid", gap: 8 }}>
            <p>
              Forgot your password? The clinic admin can reset it from <strong>Staff &amp; roles</strong>.
            </p>
            <p>You&apos;ll be signed out after 12 hours without use. On a shared computer, sign out when you&apos;re done.</p>
          </div>
        </form>
      </section>
    </main>
  );
}
