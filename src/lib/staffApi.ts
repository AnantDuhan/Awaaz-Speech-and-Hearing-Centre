// Client for the staff API (server/, see server/API.md). The site and the API
// share one address: Netlify passes /api/* to the API in production, and
// `npm run dev` does the same locally (next.config.ts), so the sign-in cookie
// is always first-party.
import type { ReportData } from "@/lib/renderReport";

export type Role = "admin" | "audiologist" | "frontdesk";
export type ReportStatus = "draft" | "final";
export type AppointmentStatus = "scheduled" | "completed" | "cancelled" | "no_show";
export type PrivacyRequestType = "access" | "correction" | "erasure" | "complaint";
export type PrivacyRequestStatus = "received" | "in_progress" | "completed" | "declined";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  branchId: string | null;
  mustChangePassword: boolean;
  mfaEnabled: boolean;
  mfaEnrollmentRequired: boolean;
  mfaVerificationRequired: boolean;
};

export type Branch = { id: string; code: string; name: string; address: string; active: boolean; createdAt: string };

export type PatientInput = {
  name: string;
  sex: "" | "Male" | "Female" | "Other";
  dateOfBirth?: string | null;
  mobile: string;
  address: string;
  homeBranchId?: string | null;
  guardianName: string;
  guardianRelation: string;
  consentBy: "self" | "guardian";
  notes: string;
};

export type Patient = Omit<PatientInput, "dateOfBirth" | "homeBranchId"> & {
  id: string;
  crNo: string;
  dateOfBirth: string | null;
  homeBranchId: string | null;
  consentAt: string;
  noticeVersion: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PatientListItem = {
  id: string;
  crNo: string;
  name: string;
  sex: string;
  dateOfBirth: string | null;
  /** Partly hidden, e.g. 98••••••10. */
  mobile: string;
  homeBranchId: string | null;
  branchName: string | null;
  reportCount: number;
  lastTestDate: string | null;
};

export type EarSummary = {
  ptaRight: number | null;
  ptaLeft: number | null;
  bandRight: string | null;
  bandLeft: string | null;
  typeRight: string;
  typeLeft: string;
};

export type PatientReport = EarSummary & {
  id: string;
  reportNo: string;
  status: ReportStatus;
  testDate: string;
  branchId: string | null;
  currentVersion: number;
};

/** The printed degree per ear, e.g. "Mild Mixed Hearing Loss", worked out by the server. */
type PrintedDegrees = { degreeRight: string | null; degreeLeft: string | null };

export type ReportListItem = EarSummary &
  PrintedDegrees & {
    id: string;
    reportNo: string;
    status: ReportStatus;
    testDate: string;
    currentVersion: number;
    patientId: string;
    patientName: string;
    branchId: string | null;
    branchName: string | null;
    createdBy: string | null;
    updatedAt: string;
  };

/** What a report version holds: the report tool's data, without the number and date. */
export type ReportPayload = Omit<ReportData, "reportNo" | "testDate">;

export type Report = {
  id: string;
  reportNo: string;
  patientId: string;
  branchId: string | null;
  status: ReportStatus;
  testDate: string;
  currentVersion: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  finalizedBy: string | null;
  finalizedAt: string | null;
  createdByName?: string | null;
  finalizedByName?: string | null;
  branchName?: string | null;
};

export type ReportVersion = EarSummary &
  PrintedDegrees & {
    id: string;
    reportId: string;
    version: number;
    data: ReportPayload;
    reason: string;
    createdBy: string | null;
    createdAt: string;
  };

export type VersionListItem = EarSummary &
  PrintedDegrees & { version: number; reason: string; createdAt: string; createdBy: string | null };

export type StaffUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  branchId: string | null;
  active: boolean;
  mustChangePassword: boolean;
  mfaEnabled: boolean;
  mfaEnrollmentRequired: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  branchName?: string | null;
};

export type AuditEntry = {
  id: number;
  at: string;
  action: string;
  entity: string;
  entityId: string | null;
  ip: string | null;
  details: Record<string, unknown> | null;
  userId: string | null;
  userName: string | null;
};

export type StatsOverview = {
  today: string;
  patients: number;
  reportsThisMonth: number;
  reportsLastMonth: number;
  openDrafts: number;
  byBranch: { branchId: string; branchName: string; reports: number }[];
  monthly: { month: string; reports: number }[];
  degreeBandsLast90Days: { band: string; ears: number }[];
};

export type Page<T> = { items: T[]; page: number; pageSize: number; total: number };

export type Appointment = {
  id: string;
  patientId: string;
  patientName: string;
  patientCrNo: string;
  branchId: string;
  branchName: string;
  assignedTo: string | null;
  assignedName: string | null;
  startsAt: string;
  durationMinutes: number;
  status: AppointmentStatus;
  notes: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PrivacyRequest = {
  id: string;
  patientId: string | null;
  patientName: string | null;
  patientCrNo: string | null;
  type: PrivacyRequestType;
  status: PrivacyRequestStatus;
  requesterName: string;
  requesterContact: string;
  requesterRelation: string;
  description: string;
  resolutionNote: string;
  receivedAt: string;
  resolvedAt: string | null;
  createdBy: string | null;
  updatedBy: string | null;
};

export type RetentionItem = {
  id: string;
  crNo: string;
  name: string;
  homeBranchId: string | null;
  branchName: string | null;
  lastVisit: string;
  retentionDueOn: string;
  retentionHold: boolean;
  retentionHoldReason: string;
  retentionHoldAt: string | null;
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "error",
    public issues: { path: string; message: string }[] = [],
  ) {
    super(message);
  }
}

// Told when any request finds the session has ended, so the staff area can send
// the person back to the sign-in page.
const unauthorizedListeners = new Set<() => void>();
export function onSessionEnded(listener: () => void) {
  unauthorizedListeners.add(listener);
  return () => void unauthorizedListeners.delete(listener);
}

type Query = Record<string, string | number | undefined | null>;
const queryString = (query: Query = {}) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
};

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check the internet connection and try again.", "offline");
  }
  if (response.status === 204) return undefined as T;
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && path !== "/auth/login") unauthorizedListeners.forEach((listener) => listener());
    throw new ApiError(
      response.status,
      json?.message ?? `The server answered ${response.status}.`,
      json?.error ?? "error",
      json?.issues ?? [],
    );
  }
  return json as T;
}

const get = <T>(path: string, query?: Query) => request<T>("GET", `${path}${queryString(query)}`);

export const api = {
  auth: {
    login: (email: string, password: string, mfaCode?: string) =>
      request<{ user: SessionUser }>("POST", "/auth/login", { email, password, mfaCode }),
    logout: () => request<void>("POST", "/auth/logout"),
    me: () => get<{ user: SessionUser }>("/auth/me"),
    changePassword: (currentPassword: string, newPassword: string) =>
      request<void>("POST", "/auth/password", { currentPassword, newPassword }),
    mfaSetup: () => request<{ secret: string; setupUri: string }>("POST", "/auth/mfa/setup"),
    mfaEnable: (code: string) => request<{ recoveryCodes: string[] }>("POST", "/auth/mfa/enable", { code }),
    mfaVerify: (code: string) => request<void>("POST", "/auth/mfa/verify", { code }),
  },
  branches: {
    list: () => get<{ items: Branch[] }>("/branches"),
    create: (branch: Pick<Branch, "code" | "name" | "address" | "active">) =>
      request<{ branch: Branch }>("POST", "/branches", branch),
    update: (id: string, change: Partial<Pick<Branch, "code" | "name" | "address" | "active">>) =>
      request<{ branch: Branch }>("PATCH", `/branches/${id}`, change),
  },
  patients: {
    list: (query: { q?: string; branchId?: string; page?: number; pageSize?: number }) =>
      get<Page<PatientListItem>>("/patients", query),
    create: (patient: PatientInput) => request<{ patient: Patient }>("POST", "/patients", patient),
    get: (id: string) => get<{ patient: Patient; reports: PatientReport[] }>(`/patients/${id}`),
    update: (id: string, change: Partial<PatientInput>) => request<{ patient: Patient }>("PATCH", `/patients/${id}`, change),
    erase: (id: string, reason: string) => request<void>("DELETE", `/patients/${id}`, { reason }),
    exportAll: (id: string) => get<unknown>(`/patients/${id}/export`),
  },
  reports: {
    list: (query: {
      q?: string;
      patientId?: string;
      branchId?: string;
      status?: ReportStatus;
      from?: string;
      to?: string;
      page?: number;
      pageSize?: number;
    }) => get<Page<ReportListItem>>("/reports", query),
    create: (report: { patientId: string; testDate: string; data: ReportPayload; branchId?: string | null }) =>
      request<{ report: Report }>("POST", "/reports", report),
    get: (id: string) =>
      get<{ report: Report; patient: { id: string; name: string; crNo: string | null }; version: ReportVersion }>(
        `/reports/${id}`,
      ),
    update: (id: string, change: { testDate?: string; branchId?: string | null; data?: ReportPayload }) =>
      request<{ report: Report }>("PATCH", `/reports/${id}`, change),
    removeDraft: (id: string) => request<void>("DELETE", `/reports/${id}`),
    finalize: (id: string) => request<{ report: Report }>("POST", `/reports/${id}/finalize`),
    amend: (id: string, change: { data: ReportPayload; reason: string; testDate?: string }) =>
      request<{ report: Report }>("POST", `/reports/${id}/amend`, change),
    versions: (id: string) => get<{ items: VersionListItem[] }>(`/reports/${id}/versions`),
    version: (id: string, version: number) =>
      get<{ report: Report; version: ReportVersion }>(`/reports/${id}/versions/${version}`),
  },
  users: {
    list: () => get<{ items: StaffUser[] }>("/users"),
    create: (user: { name: string; email: string; role: Role; branchId?: string | null; temporaryPassword: string }) =>
      request<{ user: StaffUser }>("POST", "/users", user),
    update: (id: string, change: Partial<Pick<StaffUser, "name" | "role" | "branchId" | "active">>) =>
      request<{ user: StaffUser }>("PATCH", `/users/${id}`, change),
    remove: (id: string) => request<void>("DELETE", `/users/${id}`),
    resetPassword: (id: string, temporaryPassword: string) =>
      request<void>("POST", `/users/${id}/reset-password`, { temporaryPassword }),
    resetMfa: (id: string) => request<void>("POST", `/users/${id}/reset-mfa`),
  },
  stats: {
    overview: (branchId?: string) => get<StatsOverview>("/stats/overview", { branchId }),
  },
  appointments: {
    list: (query: {
      q?: string;
      branchId?: string;
      patientId?: string;
      status?: AppointmentStatus;
      from?: string;
      to?: string;
      page?: number;
      pageSize?: number;
    }) => get<Page<Appointment>>("/appointments", query),
    assignees: (branchId: string) => get<{ items: { id: string; name: string; role: Role }[] }>("/appointments/assignees", { branchId }),
    create: (appointment: {
      patientId: string;
      branchId?: string;
      assignedTo?: string | null;
      startsAt: string;
      durationMinutes: number;
      notes: string;
    }) => request<{ appointment: Appointment }>("POST", "/appointments", appointment),
    update: (
      id: string,
      change: { startsAt?: string; assignedTo?: string | null; durationMinutes?: number; status?: AppointmentStatus; notes?: string },
    ) => request<{ appointment: Appointment }>("PATCH", `/appointments/${id}`, change),
  },
  privacyRequests: {
    list: (query: { q?: string; type?: PrivacyRequestType; status?: PrivacyRequestStatus; page?: number; pageSize?: number }) =>
      get<Page<PrivacyRequest>>("/privacy-requests", query),
    create: (body: {
      patientId?: string | null;
      type: PrivacyRequestType;
      requesterName: string;
      requesterContact: string;
      requesterRelation: string;
      description: string;
    }) => request<{ request: PrivacyRequest }>("POST", "/privacy-requests", body),
    update: (
      id: string,
      body: { status?: PrivacyRequestStatus; resolutionNote?: string; erasePatient?: boolean },
    ) => request<{ request: PrivacyRequest }>("PATCH", `/privacy-requests/${id}`, body),
  },
  retention: {
    due: (query: { page?: number; pageSize?: number }) => get<Page<RetentionItem>>("/retention/due", query),
    hold: (id: string, held: boolean, reason: string) =>
      request<{ patient: Pick<RetentionItem, "id" | "retentionHold" | "retentionHoldReason" | "retentionHoldAt"> }>(
        "PATCH",
        `/retention/${id}/hold`,
        { held, reason },
      ),
  },
  audit: {
    list: (query: {
      userId?: string;
      entity?: string;
      entityId?: string;
      action?: string;
      from?: string;
      to?: string;
      page?: number;
      pageSize?: number;
    }) => get<Page<AuditEntry>>("/audit", query),
  },
};

/** Splits the report tool's data into what the API stores as a version, and the number and date. */
export function toPayload(data: ReportData): ReportPayload {
  return {
    patient: data.patient,
    scaleId: data.scaleId,
    degree: data.degree,
    lossType: data.lossType,
    thresholds: data.thresholds,
    audiologist: data.audiologist,
  };
}
