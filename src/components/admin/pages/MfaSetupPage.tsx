"use client";

import { useEffect, useState, type FormEvent } from "react";
import { QRCodeSVG } from "qrcode.react";
import { api } from "@/lib/staffApi";
import { useStaff } from "../StaffApp";
import { ErrorNotice, Field } from "../ui";
import styles from "../admin.module.css";

export function MfaSetupPage() {
  const { user, setUser, signOut } = useStaff();
  const verificationRequired = user.mfaVerificationRequired;
  const [setup, setSetup] = useState<{ secret: string; setupUri: string } | null>(null);
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (verificationRequired || !user.mfaEnrollmentRequired) return;
    let cancelled = false;
    api.auth.mfaSetup().then(
      (result) => {
        if (!cancelled) setSetup(result);
      },
      (problem: unknown) => {
        if (!cancelled) setError(problem);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [user.mfaEnrollmentRequired, verificationRequired]);

  const enable = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (verificationRequired) {
        await api.auth.mfaVerify(code);
        const { user: updated } = await api.auth.me();
        setUser(updated);
      } else {
        const result = await api.auth.mfaEnable(code);
        setRecoveryCodes(result.recoveryCodes);
      }
    } catch (problem) {
      setError(problem);
      if (verificationRequired) setCode("");
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    setBusy(true);
    setError(null);
    try {
      const { user: updated } = await api.auth.me();
      setUser(updated);
    } catch (problem) {
      setError(problem);
      setBusy(false);
    }
  };

  return (
    <main className={styles.signIn}>
      <section className={styles.signInPanel}>
        <div className={styles.signInCard}>
          <div className={styles.titleBlock}>
            <h1 className={styles.title} style={{ fontSize: 30 }}>
              {recoveryCodes
                ? "Save your recovery codes"
                : verificationRequired
                  ? "Verify multi-factor authentication"
                  : "Set up multi-factor authentication"}
            </h1>
            <p className={styles.cardNote}>
              {recoveryCodes
                ? "These codes are shown once. Keep them somewhere private and separate from your password."
                : verificationRequired
                  ? `Hi ${user.name}. Change your password first, then enter an authenticator code to finish signing in.`
                  : `Hi ${user.name}. Admin and audiologist accounts need an authenticator app to protect patient records.`}
            </p>
          </div>
          <ErrorNotice error={error} />
          {recoveryCodes ? (
            <>
              <ul className={styles.form} style={{ margin: 0, paddingLeft: 20 }}>
                {recoveryCodes.map((recoveryCode) => (
                  <li key={recoveryCode}>
                    <code>{recoveryCode}</code>
                  </li>
                ))}
              </ul>
              <button type="button" className={styles.btn} disabled={busy} onClick={finish}>
                {busy ? "Continuing…" : "I saved these codes"}
              </button>
            </>
          ) : verificationRequired ? (
            <form className={styles.form} onSubmit={enable}>
              <Field
                label="Authenticator or recovery code"
                htmlFor="mfa-code"
                hint="Use a fresh code for this account. A code already accepted cannot be reused; check that your device time is automatic."
              >
                <input
                  id="mfa-code"
                  type="text"
                  inputMode="text"
                  autoComplete="one-time-code"
                  required
                  maxLength={32}
                  className={styles.input}
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\s/g, ""))}
                />
              </Field>
              <button type="submit" className={styles.btn} disabled={busy || !code.trim()}>
                {busy ? "Verifying…" : "Verify and continue"}
              </button>
            </form>
          ) : setup ? (
            <form className={styles.form} onSubmit={enable}>
              <div className={styles.notice}>
                <p>Scan this QR code with your authenticator app to add {user.email}.</p>
                <div style={{ display: "grid", justifyItems: "center", gap: 12, margin: "18px 0" }}>
                  <div style={{ padding: 12, borderRadius: 8, background: "#fff" }}>
                    <QRCodeSVG
                      value={setup.setupUri}
                      size={220}
                      level="M"
                      marginSize={4}
                      title="Authenticator setup QR code"
                    />
                  </div>
                  <details style={{ width: "100%" }}>
                    <summary style={{ cursor: "pointer", fontWeight: 700 }}>Can&apos;t scan? Enter the setup key manually</summary>
                    <p className={styles.code} style={{ overflowWrap: "anywhere", marginBottom: 0 }}>
                      {setup.secret}
                    </p>
                  </details>
                </div>
                <p className={styles.small}>After adding the account, enter the current six-digit code below.</p>
              </div>
              <Field label="Six-digit authenticator code" htmlFor="mfa-code" hint="Enter the current code from your app.">
                <input
                  id="mfa-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  pattern="[0-9]{6}"
                  maxLength={6}
                  className={styles.input}
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
                />
              </Field>
              <button type="submit" className={styles.btn} disabled={busy || code.length !== 6}>
                {busy ? "Verifying…" : "Verify and enable"}
              </button>
            </form>
          ) : (
            <p className={styles.cardNote}>Preparing your setup key…</p>
          )}
          {!recoveryCodes ? (
            <button type="button" className={styles.linkButton} disabled={busy} onClick={() => void signOut()}>
              Sign out and return to staff sign-in
            </button>
          ) : null}
        </div>
      </section>
    </main>
  );
}
