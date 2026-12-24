"use client";

import { useState, type FormEvent } from "react";
import { api, type Branch } from "@/lib/staffApi";
import { AdminOnly } from "./AdminOnly";
import { ErrorNotice, Field, fieldErrors, Loading, useBranches } from "../ui";
import styles from "../admin.module.css";

export function SettingsPage() {
  return (
    <AdminOnly>
      <Settings />
    </AdminOnly>
  );
}

function Settings() {
  const branches = useBranches();

  return (
    <>
      <header className={styles.titleBlock}>
        <h1 className={styles.title}>Settings</h1>
        <p className={styles.subtitle}>Branches, and what the clinic still has to decide.</p>
      </header>

      <section className={styles.card}>
        <h2 className={styles.cardTitle}>Branches</h2>
        <ErrorNotice error={branches.error} />
        {!branches.data ? (
          <Loading />
        ) : (
          <div className={styles.tablePlain}>
            <table className={styles.table} style={{ minWidth: 720 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: "10%" }}>Code</th>
                  <th scope="col" style={{ width: "24%" }}>Name</th>
                  <th scope="col" style={{ width: "40%" }}>Address</th>
                  <th scope="col" style={{ width: "12%" }}>Status</th>
                  <th scope="col" style={{ width: "14%" }}>
                    <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {branches.data.map((branch) => (
                  <BranchRow key={branch.id} branch={branch} onChanged={branches.reload} />
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className={styles.cardNote}>A branch that closes is marked closed, not deleted, so its old reports keep their branch.</p>
        <AddBranch onAdded={branches.reload} />
      </section>

      <div className={styles.grid}>
        <section className={styles.card}>
          <h2 className={styles.cardTitle}>Records and backups</h2>
          <ul className={styles.form} style={{ gap: 12, margin: 0, paddingLeft: 20, fontSize: 15 }}>
            <li>
              <strong>Audit log:</strong> kept at least a year. The database refuses to change or delete it sooner.
            </li>
            <li>
              <strong>Backups:</strong> daily, by the database host. Test restoring one, and note the date.
            </li>
            <li>
              <strong>How long to keep patient records:</strong> the clinic decides, then erases records after that time.
            </li>
            <li>
              <strong>If data leaks:</strong> tell the Data Protection Board and the patients, with a full report within 72 hours.
              Decide now who does that.
            </li>
          </ul>
        </section>
        <section className={styles.card}>
          <h2 className={styles.cardTitle}>Privacy notice</h2>
          <p>
            Each patient&apos;s record keeps the version of the notice they agreed to. When the wording changes, change
            NOTICE_VERSION in server/src/config.ts and the notice on the registration page.
          </p>
          <p className={styles.cardNote}>The full checklist is in server/README.md, under “The law”.</p>
        </section>
      </div>
    </>
  );
}

function BranchRow({ branch, onChanged }: { branch: Branch; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(branch.name);
  const [address, setAddress] = useState(branch.address);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const save = async (change: Partial<Branch>) => {
    setBusy(true);
    setError(null);
    try {
      await api.branches.update(branch.id, change);
      setEditing(false);
      onChanged();
    } catch (problem) {
      setError(problem);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <tr>
        <td className={styles.strong}>{branch.code}</td>
        <td>{editing ? <input aria-label="Branch name" className={styles.input} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /> : <strong>{branch.name}</strong>}</td>
        <td>
          {editing ? (
            <input aria-label="Branch address" className={styles.input} value={address} maxLength={200} onChange={(e) => setAddress(e.target.value)} />
          ) : (
            branch.address || <span className={styles.muted}>—</span>
          )}
        </td>
        <td>
          {branch.active ? (
            <span className={styles.meta} style={{ color: "var(--ink)", fontWeight: 700 }}>
              <span className={styles.dot} aria-hidden="true" />
              Open
            </span>
          ) : (
            <span className={`${styles.chip} ${styles.chipOff}`}>Closed</span>
          )}
        </td>
        <td>
          <span className={styles.actions} style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
            {editing ? (
              <>
                <button type="button" className={`${styles.btn} ${styles.btnSmall}`} disabled={busy} onClick={() => save({ name, address })}>
                  Save
                </button>
                <button type="button" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`} onClick={() => setEditing(false)}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button type="button" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`} onClick={() => setEditing(true)}>
                  Edit
                </button>
                <button type="button" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`} disabled={busy} onClick={() => save({ active: !branch.active })}>
                  {branch.active ? "Close" : "Reopen"}
                </button>
              </>
            )}
          </span>
        </td>
      </tr>
      {error ? (
        <tr>
          <td colSpan={5} style={{ borderTop: 0, paddingTop: 0 }}>
            <ErrorNotice error={error} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

function AddBranch({ onAdded }: { onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const errors = fieldErrors(error);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.branches.create({ code: code.toUpperCase(), name, address, active: true });
      setOpen(false);
      setCode("");
      setName("");
      setAddress("");
      onAdded();
    } catch (problem) {
      setError(problem);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} style={{ alignSelf: "flex-start" }} onClick={() => setOpen(true)}>
        Add branch
      </button>
    );
  }
  return (
    <form className={styles.fieldset} onSubmit={submit}>
      <ErrorNotice error={error} title="Not added." />
      <div className={styles.fields}>
        <Field label="Code" htmlFor="b-code" hint="2–6 capital letters, e.g. HLD" error={errors.code}>
          <input id="b-code" required maxLength={6} className={styles.input} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        </Field>
        <Field label="Name" htmlFor="b-name" error={errors.name}>
          <input id="b-name" required maxLength={80} className={styles.input} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Address" htmlFor="b-address" error={errors.address}>
          <input id="b-address" maxLength={200} className={styles.input} value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
      </div>
      <p className={styles.small}>A new branch&apos;s address isn&apos;t on the printed letterhead yet: that&apos;s in the report tool&apos;s code (CLINIC).</p>
      <div className={styles.actions}>
        <button type="submit" className={styles.btn} disabled={busy}>
          {busy ? "Adding…" : "Add branch"}
        </button>
        <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
