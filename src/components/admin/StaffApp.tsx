"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { LOGO_IMAGE } from "@/components/Logo";
import { api, ApiError, onSessionEnded, type SessionUser } from "@/lib/staffApi";
import { ROLE_LABEL, initials } from "./format";
import { Icon, type IconName } from "./icons";
import styles from "./admin.module.css";

export type StaffSession = {
  user: SessionUser;
  setUser: (user: SessionUser) => void;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<StaffSession | null>(null);

/** The signed-in staff member. Only inside the staff area's pages. */
export function useStaff() {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useStaff() is only available inside the staff area.");
  return session;
}

export function StaffSessionProvider({ session, children }: { session: StaffSession; children: ReactNode }) {
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

/** Pages that work without a session, and pages shown without the sidebar. */
const SIGN_IN = "/admin/sign-in";
const PASSWORD = "/admin/password";
const MFA = "/admin/mfa";

type State = { status: "loading" } | { status: "out" } | { status: "in"; user: SessionUser } | { status: "error"; message: string };

const strip = (path: string) => (path.length > 1 ? path.replace(/\/+$/, "") : path);

export function StaffApp({ children }: { children: ReactNode }) {
  const pathname = strip(usePathname() ?? "");
  const router = useRouter();
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(() => {
    api.auth
      .me()
      .then(({ user }) => setState({ status: "in", user }))
      .catch((error: unknown) => {
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) setState({ status: "out" });
        else setState({ status: "error", message: error instanceof Error ? error.message : "Something went wrong." });
      });
  }, []);

  useEffect(load, [load]);
  useEffect(() => onSessionEnded(() => setState({ status: "out" })), []);

  // Send people where they belong: signed out → sign-in; temporary password →
  // change it first; already signed in → away from the sign-in page.
  useEffect(() => {
    if (state.status === "out" && pathname !== SIGN_IN) {
      const back = `${pathname}${window.location.search}`;
      router.replace(`${SIGN_IN}${back && back !== "/admin" ? `?next=${encodeURIComponent(back)}` : ""}`);
    }
    if (state.status === "in") {
      if (state.user.mustChangePassword) {
        if (pathname !== PASSWORD) router.replace(PASSWORD);
      } else if (state.user.mfaEnrollmentRequired || state.user.mfaVerificationRequired) {
        if (pathname !== MFA) router.replace(MFA);
      } else if (pathname === MFA) {
        router.replace("/admin");
      } else if (pathname === SIGN_IN) {
        const next = new URLSearchParams(window.location.search).get("next");
        router.replace(next && next.startsWith("/admin") ? next : "/admin");
      }
    }
  }, [state, pathname, router]);

  const setUser = useCallback((user: SessionUser) => setState({ status: "in", user }), []);
  const signOut = useCallback(async () => {
    await api.auth.logout().catch(() => undefined);
    setState({ status: "out" });
  }, []);

  if (state.status === "loading") return <div className={styles.loading}>Loading…</div>;
  if (state.status === "error") {
    return (
      <div className={styles.loading}>
        <div className={styles.card} style={{ maxWidth: 460 }}>
          <h1 className={styles.cardTitle}>The staff area can&apos;t reach the server</h1>
          <p className={styles.cardNote}>{state.message}</p>
          <button
            type="button"
            className={styles.btn}
            onClick={() => {
              setState({ status: "loading" });
              load();
            }}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }
  if (state.status === "out") {
    return pathname === SIGN_IN ? (
      <SignInSetterContext.Provider value={setUser}>{children}</SignInSetterContext.Provider>
    ) : (
      <div className={styles.loading}>Opening the sign-in page…</div>
    );
  }
  if (state.user.role !== "admin" && !state.user.branchId) {
    return (
      <div className={styles.loading}>
        <div className={styles.card} style={{ maxWidth: 460 }}>
          <h1 className={styles.cardTitle}>Branch assignment required</h1>
          <p className={styles.cardNote}>Ask an admin to assign your account to a branch before accessing patient records.</p>
          <button type="button" className={styles.btn} onClick={signOut}>
            Sign out
          </button>
        </div>
      </div>
    );
  }
  // Signed in but on the sign-in page: the effect above is moving them on.
  if (pathname === SIGN_IN) return <div className={styles.loading}>Signing in…</div>;

  const session: StaffSession = { user: state.user, setUser, signOut };
  const bare =
    pathname === PASSWORD ||
    pathname === MFA ||
    state.user.mustChangePassword ||
    state.user.mfaEnrollmentRequired ||
    state.user.mfaVerificationRequired;
  return (
    <StaffSessionProvider session={session}>
      {bare ? children : <Shell pathname={pathname}>{children}</Shell>}
    </StaffSessionProvider>
  );
}

// The sign-in page hands the new session back before anyone is signed in.
export const SignInSetterContext = createContext<((user: SessionUser) => void) | null>(null);

type NavItem = { href: string; label: string; icon: IconName };
const NAV: NavItem[] = [
  { href: "/admin", label: "Dashboard", icon: "dashboard" },
  { href: "/admin/patients", label: "Patients", icon: "patients" },
  { href: "/admin/reports", label: "Reports", icon: "reports" },
  { href: "/admin/appointments", label: "Appointments", icon: "calendar" },
];
const ADMIN_NAV: NavItem[] = [
  { href: "/admin/staff", label: "Staff & roles", icon: "staff" },
  { href: "/admin/audit", label: "Audit log", icon: "audit" },
  { href: "/admin/privacy", label: "Privacy & retention", icon: "privacy" },
  { href: "/admin/settings", label: "Settings", icon: "settings" },
];

function Shell({ pathname, children }: { pathname: string; children: ReactNode }) {
  const { user, signOut } = useStaff();
  const isCurrent = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href));
  const link = (item: NavItem) => (
    <Link
      key={item.href}
      href={item.href}
      className={styles.navLink}
      aria-current={isCurrent(item.href) ? "page" : undefined}
    >
      <Icon name={item.icon} />
      {item.label}
    </Link>
  );

  return (
    <div className={styles.app}>
      <div className={styles.sidebar}>
        <nav className={styles.sidebarInner} aria-label="Staff area">
          <Link href="/admin" className={styles.brand}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a fixed, tiny image; next/image adds nothing here */}
            <img src={LOGO_IMAGE.src} alt="" />
            <span>
              <span className={styles.brandName}>Aawaz</span>
              <span className={styles.brandSub}>Staff area</span>
            </span>
          </Link>
          <Link href="/admin/reports/new" className={styles.newReport}>
            <Icon name="plus" size={18} />
            New report
          </Link>
          <div className={styles.nav}>{NAV.map(link)}</div>
          {user.role === "admin" ? (
            <div className={styles.nav}>
              <span className={styles.navHeading}>Admin</span>
              {ADMIN_NAV.map(link)}
            </div>
          ) : null}
          <div className={styles.userCard}>
            <div className={styles.userRow}>
              <span className={styles.avatar} aria-hidden="true">
                {initials(user.name)}
              </span>
              <span>
                <span className={styles.userName}>{user.name}</span>
                <span className={styles.userRole}>{ROLE_LABEL[user.role]}</span>
              </span>
            </div>
            <div className={styles.userLinks}>
              <Link href={PASSWORD} className={styles.userLink}>
                Change password
              </Link>
              <button type="button" className={styles.userLink} onClick={signOut}>
                Sign out
              </button>
            </div>
          </div>
        </nav>
      </div>
      <main className={styles.main}>{children}</main>
    </div>
  );
}
