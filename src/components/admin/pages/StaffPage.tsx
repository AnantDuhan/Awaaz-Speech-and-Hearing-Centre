"use client";

import { useState, type FormEvent } from "react";
import { api, type Role, type StaffUser } from "@/lib/staffApi";
import { formatDateTime, ROLE_LABEL, temporaryPassword } from "../format";
import { useStaff } from "../StaffApp";
import { AdminOnly } from "./AdminOnly";
import { Icon } from "../icons";
import { BranchSelect, ErrorNotice, Field, fieldErrors, Loading, RoleChip, useBranches, useLoad } from "../ui";
import styles from "../admin.module.css";

const ROLES: Role[] = ["frontdesk", "audiologist", "admin"];
const TASKS: { task: string; roles: Role[] }[] = [
  { task: "Find, register and edit patients", roles: ["frontdesk", "audiologist", "admin"] },
  { task: "Write and edit draft reports", roles: ["frontdesk", "audiologist", "admin"] },
  { task: "Finalise and correct reports", roles: ["audiologist", "admin"] },
  { task: "Staff, branches, audit log", roles: ["admin"] },
  { task: "Export or erase a patient's data", roles: ["admin"] },
];

export function StaffPage() {
  return (
    <AdminOnly>
      <Staff />
    </AdminOnly>
  );
}

function Staff() {
  const users = useLoad(() => api.users.list().then((r) => r.items), []);
  const branches = useBranches();
  const [handover, setHandover] = useState<{ name: string; password: string } | null>(null);

  return (
    <>
      <header className={styles.pageHead}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>Staff &amp; roles</h1>
          <p className={styles.subtitle}>One account for each person. Never share a sign-in.</p>
        </div>
        <a href="#add" className={styles.btn}>
          Add staff member
        </a>
      </header>

      {handover ? (
        <div className={`${styles.notice} ${styles.noticeOk}`} role="status">
          <p>
            <strong>Temporary password for {handover.name}:</strong>
          </p>
          <p className={styles.code} style={{ margin: "8px 0" }}>
            {handover.password}
          </p>
          <p>Tell them in person, not on WhatsApp. They must change it the first time they sign in. It isn&apos;t shown again.</p>
          <button type="button" className={styles.linkButton} onClick={() => setHandover(null)}>
            Done
          </button>
        </div>
      ) : null}

      <ErrorNotice error={users.error} />
      {!users.data ? (
        <Loading />
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table} style={{ minWidth: 900 }}>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Role</th>
                <th scope="col">Branch</th>
                <th scope="col">Last sign-in</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {users.data.map((member) => (
                <StaffRow key={member.id} member={member} branches={branches.data} onChanged={users.reload} onPassword={setHandover} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className={styles.small} style={{ marginTop: -8 }}>
        Deleting an account removes its sign-in access; past activity remains in the audit log. Deactivate an account to
        retain it for possible reactivation.
      </p>

      <div className={styles.grid}>
        <AddStaff
          branches={branches.data}
          onAdded={(name, password) => {
            users.reload();
            setHandover({ name, password });
          }}
        />
        <section className={styles.card}>
          <h2 className={styles.cardTitle}>Who can do what</h2>
          <div className={styles.tablePlain}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Task</th>
                  {ROLES.map((role) => (
                    <th key={role} scope="col" style={{ textAlign: "center" }}>
                      {ROLE_LABEL[role]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {TASKS.map((row) => (
                  <tr key={row.task}>
                    <th scope="row" style={{ fontWeight: 700, fontSize: 14 }}>
                      {row.task}
                    </th>
                    {ROLES.map((role) => (
                      <td key={role} style={{ textAlign: "center" }}>
                        {row.roles.includes(role) ? (
                          <span role="img" aria-label="Yes" style={{ color: "#0f5c40", fontWeight: 900 }}>
                            ✓
                          </span>
                        ) : (
                          <span role="img" aria-label="No" className={styles.muted}>
                            —
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}

function StaffRow({
  member,
  branches,
  onChanged,
  onPassword,
}: {
  member: StaffUser;
  branches: Parameters<typeof BranchSelect>[0]["branches"];
  onChanged: () => void;
  onPassword: (handover: { name: string; password: string }) => void;
}) {
  const { user } = useStaff();
  const [editing, setEditing] = useState(false);
  const [role, setRole] = useState<Role>(member.role);
  const [branchId, setBranchId] = useState(member.branchId ?? "");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmingMfaReset, setConfirmingMfaReset] = useState(false);
  const isMe = member.id === user.id;

  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setEditing(false);
      setConfirmingDelete(false);
      onChanged();
    } catch (problem) {
      setError(problem);
    } finally {
      setBusy(false);
    }
  };

  const reset = () =>
    act(async () => {
      const password = temporaryPassword();
      await api.users.resetPassword(member.id, password);
      onPassword({ name: member.name, password });
    });

  return (
    <>
      <tr>
        <td>
          <span className={styles.stack}>
            <strong style={{ color: member.active ? undefined : "var(--muted)" }}>
              {member.name}
              {isMe ? <span className={styles.muted} style={{ fontWeight: 700 }}> (you)</span> : null}
            </strong>
            <span className={styles.small}>{member.email}</span>
          </span>
        </td>
        <td>
          {editing ? (
            <select aria-label={`Role for ${member.name}`} className={styles.input} value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          ) : (
            <RoleChip role={member.role} />
          )}
        </td>
        <td>
          {editing ? (
            <BranchSelect
              id={`branch-${member.id}`}
              value={branchId}
              onChange={setBranchId}
              branches={branches}
              allLabel={role === "admin" ? "No branch" : undefined}
              required={role !== "admin"}
            />
          ) : (
            member.branchName ?? "—"
          )}
        </td>
        <td className={styles.nowrap}>{member.lastLoginAt ? formatDateTime(member.lastLoginAt) : <span className={styles.muted}>Not yet</span>}</td>
        <td>
          <span className={styles.stack}>
            {!member.active ? (
              <span className={`${styles.chip} ${styles.chipOff}`}>Deactivated</span>
            ) : member.mustChangePassword ? (
              <span className={`${styles.chip} ${styles.chipDraft}`}>Temporary password</span>
            ) : (
              <span className={styles.meta} style={{ color: "var(--ink)", fontWeight: 700 }}>
                <span className={styles.dot} aria-hidden="true" />
                Active
              </span>
            )}
            {member.role === "admin" || member.role === "audiologist" ? (
              <span className={styles.small}>{member.mfaEnabled ? "MFA enabled" : "MFA setup required"}</span>
            ) : null}
          </span>
        </td>
        <td>
          <span className={styles.actions} style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
            {editing ? (
              <>
                <button type="button" className={`${styles.btn} ${styles.btnSmall}`} disabled={busy} onClick={() => act(() => api.users.update(member.id, { role, branchId: branchId || null }))}>
                  Save
                </button>
                <button type="button" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`} onClick={() => setEditing(false)}>
                  Cancel
                </button>
              </>
            ) : member.active ? (
              <>
                <button type="button" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`} onClick={() => setEditing(true)}>
                  Edit
                </button>
                {isMe ? null : (
                  <>
                    <button type="button" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`} disabled={busy} onClick={reset}>
                      Reset password
                    </button>
                    {member.mfaEnabled ? (
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`}
                        disabled={busy}
                        onClick={() => setConfirmingMfaReset(true)}
                      >
                        Reset MFA
                      </button>
                    ) : null}
                    <button type="button" className={`${styles.btn} ${styles.btnDanger} ${styles.btnSmall}`} disabled={busy} onClick={() => act(() => api.users.update(member.id, { active: false }))}>
                      Deactivate
                    </button>
                  </>
                )}
              </>
            ) : (
              <button type="button" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`} disabled={busy} onClick={() => act(() => api.users.update(member.id, { active: true }))}>
                Reactivate
              </button>
            )}
            {!isMe ? (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnDanger} ${styles.btnSmall}`}
                aria-label={`Delete ${member.name}`}
                title={`Delete ${member.name}`}
                disabled={busy}
                onClick={() => setConfirmingDelete(true)}
              >
                <Icon name="trash" size={18} />
              </button>
            ) : null}
          </span>
        </td>
      </tr>
      {confirmingDelete ? (
        <tr>
          <td colSpan={6} style={{ borderTop: 0, paddingTop: 0 }}>
            <div className={`${styles.notice} ${styles.noticeError}`}>
              <p>
                <strong>Delete {member.name}&apos;s account permanently?</strong> Their sign-in access will be removed.
                Past activity will remain in the audit log.
              </p>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnDangerSolid} ${styles.btnSmall}`}
                  disabled={busy}
                  onClick={() => act(() => api.users.remove(member.id))}
                >
                  {busy ? "Deleting…" : "Delete account"}
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`}
                  disabled={busy}
                  onClick={() => setConfirmingDelete(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          </td>
        </tr>
      ) : null}
      {confirmingMfaReset ? (
        <tr>
          <td colSpan={6} style={{ borderTop: 0, paddingTop: 0 }}>
            <div className={`${styles.notice} ${styles.noticeWarn}`}>
              <p>
                <strong>Reset multi-factor authentication for {member.name}?</strong> Their current sessions will end;
                they must set up an authenticator again at their next sign-in.
              </p>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnDangerSolid} ${styles.btnSmall}`}
                  disabled={busy}
                  onClick={() => act(() => api.users.resetMfa(member.id))}
                >
                  {busy ? "Resetting…" : "Reset MFA"}
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`}
                  disabled={busy}
                  onClick={() => setConfirmingMfaReset(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          </td>
        </tr>
      ) : null}
      {error ? (
        <tr>
          <td colSpan={6} style={{ borderTop: 0, paddingTop: 0 }}>
            <ErrorNotice error={error} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

function AddStaff({
  branches,
  onAdded,
}: {
  branches: Parameters<typeof BranchSelect>[0]["branches"];
  onAdded: (name: string, password: string) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("frontdesk");
  const [branchId, setBranchId] = useState("");
  const [password, setPassword] = useState(temporaryPassword);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const errors = fieldErrors(error);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.users.create({ name, email, role, branchId: branchId || null, temporaryPassword: password });
      onAdded(name, password);
      setName("");
      setEmail("");
      setPassword(temporaryPassword());
    } catch (problem) {
      setError(problem);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form id="add" className={styles.card} onSubmit={submit}>
      <h2 className={styles.cardTitle}>Add staff member</h2>
      <ErrorNotice error={error} title="Not added." />
      <div className={styles.fields}>
        <Field label="Name" htmlFor="new-name" error={errors.name}>
          <input id="new-name" required maxLength={80} className={styles.input} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Email" htmlFor="new-email" error={errors.email}>
          <input id="new-email" type="email" required className={styles.input} value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Role" htmlFor="new-role">
          <select id="new-role" className={styles.input} value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Branch" htmlFor="new-branch" required={role !== "admin"}>
          <BranchSelect
            id="new-branch"
            value={branchId}
            onChange={setBranchId}
            branches={branches}
            allLabel={role === "admin" ? "No branch" : undefined}
            required={role !== "admin"}
          />
        </Field>
      </div>
      <div className={styles.field}>
        <span className={styles.label}>Temporary password</span>
        <span className={styles.actions} style={{ flexWrap: "nowrap" }}>
          <code className={styles.code} style={{ flex: 1 }}>
            {password}
          </code>
          <button type="button" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSmall}`} onClick={() => setPassword(temporaryPassword())}>
            New one
          </button>
        </span>
        <span className={styles.hint}>They must change it the first time they sign in.</span>
      </div>
      <button type="submit" className={styles.btn} disabled={busy} style={{ alignSelf: "flex-start" }}>
        {busy ? "Creating…" : "Create account"}
      </button>
    </form>
  );
}
