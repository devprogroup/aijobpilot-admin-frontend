import type {
  CreditTransactionType,
  ApplicationStatusSummary,
  ApplicationSite,
  ApplicationSitePayload,
  User,
  UserDetails,
  UserAccessHistory,
  UserCustomPrompts,
  UserUrlSubmission,
  UrlSubmissionFileKind,
  ClientDeletionResult,
  AdminProfileDetails,
  AdminApplication,
  ApplicationFilters,
  ApplicationFilterProfile,
  ApplicationFilterUser,
  ApplicationStatus,
  ServiceHealth,
  AppConfig,
  LlmModelsResponse,
  LlmPromptsResponse,
  LlmUseCaseConfig,
  BonusPlan,
  BonusPlanPayload,
  ManagedApiKey,
  EmailTemplate,
  EmailTemplatePayload,
  GoogleApp,
  GoogleAppPayload,
  GoogleAppTokenCheck,
  ProxyView,
  ProxyCheck,
  ProxyPayload,
  ProxySettings,
  UserProxy,
  UserProxyFilters,
  UserProxyCounts,
  ProfileProxySetting,
  ManagedFaq,
  AdminUser,
  AdminUserRole,
  ProviderBalance,
  AdminDepositAddress,
  PaymentNetwork,
  SystemMetrics,
  CleanupReport,
  MaintenanceEntry,
  MaintenancePayload,
  AdminEmail,
  ClientMailingPayload,
  ClientMailingResult,
  EmailStatusFilter,
  AdminEmailSummary,
  InboundEmail,
  InboundEmailSummary,
  AdminCompany,
  CompanyBoard,
  CompanyJob,
  CompanyPayload,
  Pagination,
  IngestionDay,
  IngestionSite,
  IngestionSummary,
} from "./types";

const base = import.meta.env.VITE_API_URL || "http://localhost:4100/api";
const ADMIN_TOKEN_KEY = "jobpilot.adminToken";
/** A /imgs/<file> company logo, served by the admin API next to /api. */
export const companyLogoUrl = (logo: string | null) => (logo ? `${base.replace(/\/api\/?$/, "")}${logo}` : null);
export const getAdminToken = () => window.localStorage.getItem(ADMIN_TOKEN_KEY);
const setAdminToken = (token: string | null) => {
  if (token) window.localStorage.setItem(ADMIN_TOKEN_KEY, token);
  else window.localStorage.removeItem(ADMIN_TOKEN_KEY);
};

/** A request the API refused: its HTTP status and JSON answer (`body.code` names the case where
 * the API sets one, e.g. "proxy_in_use"). */
export class ApiError extends Error {
  status: number;
  body: Record<string, unknown>;
  constructor(message: string, status: number, body: Record<string, unknown>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = getAdminToken();
  const response = await fetch(`${base}${path}`, {
    ...options,
    credentials: "omit",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options?.headers,
    },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    if (response.status === 401) {
      setAdminToken(null);
      if (path !== "/auth/login" && path !== "/auth/me") {
        window.dispatchEvent(new Event("admin:unauthorized"));
      }
    }
    throw new ApiError(body.error || `Request failed (${response.status})`, response.status, body && typeof body === "object" ? body : {});
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}
export const api = {
  supportMessages: () => request<{ messages: SupportMessage[] }>("/support-messages"),
  replyToSupportMessage: (id: number, content: string, level: SupportMessageLevel = "normal") =>
    request<{ sent: boolean }>(`/support-messages/${id}/reply`, { method: "POST", body: JSON.stringify({ content, level }) }),
  markSupportMessageRead: (id: number) =>
    request<{ id: number; isRead: boolean }>(`/support-messages/${id}/read`, { method: "POST" }),
  supportAttachment: async (id: number, index: number) => {
    const token = getAdminToken();
    const response = await fetch(`${base}/support-messages/${id}/attachments/${index}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!response.ok) throw new Error("Unable to load this attachment.");
    return URL.createObjectURL(await response.blob());
  },
  applications: (page: number, filters: ApplicationFilters) =>
    request<{ applications: AdminApplication[]; total: number; page: number; pageSize: number; locationCredit?: { text: string; url: string } | null }>(`/applications?${new URLSearchParams({
      page: String(page),
      ...(filters.search ? { search: filters.search } : {}),
      ...(filters.from ? { from: filters.from } : {}),
      ...(filters.to ? { to: filters.to } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.applicationSiteId ? { applicationSiteId: String(filters.applicationSiteId) } : {}),
      ...(filters.userId ? { userId: String(filters.userId) } : {}),
      ...(filters.profileId ? { profileId: String(filters.profileId) } : {}),
      ...(filters.id ? { id: filters.id } : {}),
      ...(filters.job ? { job: filters.job } : {}),
      ...(filters.company ? { company: filters.company } : {}),
      ...(filters.source ? { source: filters.source } : {}),
      ...(filters.appliedFrom ? { appliedFrom: filters.appliedFrom } : {}),
      ...(filters.appliedTo ? { appliedTo: filters.appliedTo } : {}),
      ...(filters.proxy ? { proxy: filters.proxy } : {}),
      ...(filters.proxyId ? { proxyId: String(filters.proxyId) } : {}),
      ...(filters.exitCountry ? { exitCountry: filters.exitCountry } : {}),
      ...(filters.exitVia ? { exitVia: filters.exitVia } : {}),
      ...(filters.sortBy ? { sortBy: filters.sortBy } : {}),
      ...(filters.sortDir ? { sortDir: filters.sortDir } : {}),
    })}`),
  /** The filtered applications as a zip ({profileId}/{applicationId}/ with job.txt, resume and screenshots). */
  exportApplications: async (filters: ApplicationFilters) => {
    const token = getAdminToken();
    const params = new URLSearchParams(Object.entries(filters)
      .filter(([key, value]) => value !== undefined && value !== "" && key !== "sortBy" && key !== "sortDir")
      .map(([key, value]) => [key, String(value)]));
    const response = await fetch(`${base}/applications/export?${params}`, {
      credentials: "omit",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (response.status === 401) {
      setAdminToken(null);
      window.dispatchEvent(new Event("admin:unauthorized"));
    }
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || "Unable to export applications.");
    }
    const fileName = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? "applications.zip";
    return { blob: await response.blob(), fileName };
  },
  cancelApplication: (applicationId: number) =>
    request<void>(`/applications/${applicationId}`, { method: "DELETE" }),
  applicationFilterUsers: (search: string) =>
    request<{ users: ApplicationFilterUser[] }>(`/applications/filter-users?${new URLSearchParams({ search })}`),
  applicationFilterProfiles: (userId: number) =>
    request<{ profiles: ApplicationFilterProfile[] }>(`/applications/filter-users/${userId}/profiles`),
  retryApplication: (applicationId: number) =>
    request<{ id: number; status: "queued" }>(`/applications/${applicationId}/retry`, { method: "POST" }),
  setApplicationStatus: (applicationId: number, status: ApplicationStatus, client: { shownToClient?: boolean; clientNote?: string | null } = {}) =>
    // Set to "applied", the client is charged for it once (charged: the amount, 0 when already charged).
    // shownToClient / clientNote: what the client sees of it (left out: unchanged).
    request<{ id: number; status: ApplicationStatus; clientVisible?: boolean | null; clientNote?: string | null; shownToClient?: boolean; charged?: number; balanceAfter?: number | null }>(`/applications/${applicationId}/status`, { method: "PATCH", body: JSON.stringify({ status, ...client }) }),
  setApplicationSource: (applicationId: number, source: AdminApplication["source"]) =>
    request<{ id: number; source: AdminApplication["source"] }>(`/applications/${applicationId}/source`, { method: "PATCH", body: JSON.stringify({ source }) }),
  applicationLog: (applicationId: number) =>
    request<{ content: string }>(`/applications/${applicationId}/log`),
  applicationScreenshot: async (applicationId: number, key: "preview" | "result") => {
    const token = getAdminToken();
    const response = await fetch(`${base}/applications/${applicationId}/screenshots/${key}`, {
      credentials: "omit",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (response.status === 401) {
      setAdminToken(null);
      window.dispatchEvent(new Event("admin:unauthorized"));
    }
    if (!response.ok) throw new Error("Unable to load application screenshot.");
    return URL.createObjectURL(await response.blob());
  },
  /** The application's tailored resume as an object URL (the request needs the admin token). */
  applicationTailoredResume: async (applicationId: number) => {
    const token = getAdminToken();
    const response = await fetch(`${base}/applications/${applicationId}/tailored-resume`, {
      credentials: "omit",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (response.status === 401) {
      setAdminToken(null);
      window.dispatchEvent(new Event("admin:unauthorized"));
    }
    if (!response.ok) throw new Error("Unable to load the tailored resume.");
    return URL.createObjectURL(await response.blob());
  },
  failedApplicationStats: (from: string, to: string) =>
    request<{ total: number; /** Of total, the failed rows waiting on the customer (action required). */ needsUser?: number; bySite: { siteName: string; applied: number; failed: number; failedNeedingUser?: number }[]; byStatus: { status: string; count: number; needsUser?: number }[]; runningByMode: { headless: number; headed: number; "chrome-extension": number } }>(`/applications/failed/stats?${new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) })}`),
  wakeApplicationWorker: () =>
    request<{ ok: true }>("/applications/worker/wake", { method: "POST" }),
  applicationStatusSummary: (from: string, to: string) =>
    request<ApplicationStatusSummary>(`/applications/status-summary?${new URLSearchParams({ from, to })}`),
  ingestionSummary: (hours = 24) =>
    request<IngestionSummary>(`/ingestion/summary?hours=${hours}`),
  ingestionHistory: (page = 1) =>
    request<{ days: IngestionDay[]; sites: IngestionSite[]; /** UTC "HH:mm" each day starts at */ dayStartsAt: string; pagination: Pagination }>(`/ingestion/history?page=${page}`),
  applicationSites: () => request<{ applicationSites: ApplicationSite[] }>("/application-sites"),
  createApplicationSite: (payload: ApplicationSitePayload) =>
    request<{ applicationSite: ApplicationSite }>("/application-sites", { method: "POST", body: JSON.stringify(payload) }),
  updateApplicationSite: (id: number, payload: Partial<ApplicationSitePayload>) =>
    request<{ applicationSite: ApplicationSite }>(`/application-sites/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  login: async (email: string, password: string) => {
    const result = await request<{ user: AdminUser; token: string }>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
    setAdminToken(result.token);
    return result;
  },
  me: () => request<{ user: AdminUser }>("/auth/me"),
  forgotAdminPassword: (email: string) => request<{ message: string }>("/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) }),
  resetAdminPassword: (token: string, password: string) => request<{ success: boolean }>("/auth/reset-password", { method: "POST", body: JSON.stringify({ token, password }) }),
  changeAdminPassword: (currentPassword: string, newPassword: string) => request<{ success: boolean }>("/auth/change-password", { method: "PUT", body: JSON.stringify({ currentPassword, newPassword }) }),
  logout: async () => {
    try { await request<void>("/auth/logout", { method: "POST" }); }
    finally { setAdminToken(null); }
  },
  adminUsers: () => request<{ adminUsers: AdminUser[] }>("/admin-users"),
  createAdminUser: (payload: { email: string; name: string | null; role: AdminUserRole; password: string }) => request<{ adminUser: AdminUser }>("/admin-users", { method: "POST", body: JSON.stringify(payload) }),
  updateAdminUser: (id: number, payload: Partial<{ email: string; name: string | null; role: AdminUserRole }>) => request<{ adminUser: AdminUser }>(`/admin-users/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  setAdminUserStatus: (id: number, status: "active" | "inactive") => request<{ adminUser: AdminUser }>(`/admin-users/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
  updateAdminUserPassword: (id: number, password: string) => request<{ ok: true }>(`/admin-users/${id}/password`, { method: "PATCH", body: JSON.stringify({ password }) }),
  deleteAdminUser: (id: number) => request<{ ok: true }>(`/admin-users/${id}`, { method: "DELETE" }),
  serviceHealth: (serviceId: ServiceHealth["id"]) =>
    request<ServiceHealth>(`/service-health/${encodeURIComponent(serviceId)}`),
  serviceLogs: () => request<{ services: { id: string; name: string; dates: string[] }[] }>("/service-logs"),
  serviceLog: (serviceId: string, date: string) =>
    request<{ content: string; truncated: boolean }>(`/service-logs/${encodeURIComponent(serviceId)}/${encodeURIComponent(date)}`),
  emails: (page: number, search: string, status: EmailStatusFilter) =>
    request<{ emails: AdminEmailSummary[]; total: number; page: number; pageSize: number }>(`/emails?${new URLSearchParams({ page: String(page), pageSize: "25", ...(search ? { search } : {}), status })}`),
  email: (id: number) => request<{ email: AdminEmail }>(`/emails/${id}`),
  deleteEmail: (id: number) => request<void>(`/emails/${id}`, { method: "DELETE" }),
  deleteAllEmails: (search: string, status: EmailStatusFilter) =>
    request<{ deleted: number }>(`/emails?${new URLSearchParams({ ...(search ? { search } : {}), status })}`, { method: "DELETE" }),
  sendClientEmail: (payload: ClientMailingPayload) =>
    request<ClientMailingResult>("/emails/send", { method: "POST", body: JSON.stringify(payload) }),
  inboundEmails: (page: number, search: string, status: EmailStatusFilter) =>
    request<{ emails: InboundEmailSummary[]; total: number; page: number; pageSize: number }>(`/inbound-emails?${new URLSearchParams({ page: String(page), pageSize: "25", ...(search ? { search } : {}), status })}`),
  inboundEmail: (id: number) => request<{ email: InboundEmail }>(`/inbound-emails/${id}`),
  deleteInboundEmail: (id: number) => request<void>(`/inbound-emails/${id}`, { method: "DELETE" }),
  deleteAllInboundEmails: (search: string, status: EmailStatusFilter) =>
    request<{ deleted: number }>(`/inbound-emails?${new URLSearchParams({ ...(search ? { search } : {}), status })}`, { method: "DELETE" }),
  systemMetrics: () => request<SystemMetrics>("/system-metrics"),
  triggerCleanup: () => request<CleanupReport>("/maintenance/cleanup", { method: "POST" }),
  maintenance: () => request<{ maintenance: MaintenanceEntry[] }>("/maintenance"),
  createMaintenance: (payload: MaintenancePayload) => request<{ maintenanceEntry: MaintenanceEntry }>("/maintenance", { method: "POST", body: JSON.stringify(payload) }),
  updateMaintenance: (id: number, payload: Partial<MaintenancePayload>) => request<{ maintenanceEntry: MaintenanceEntry }>(`/maintenance/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  startMaintenance: (id: number) => request<{ maintenanceEntry: MaintenanceEntry }>(`/maintenance/${id}/start`, { method: "POST" }),
  finishMaintenance: (id: number) => request<{ maintenanceEntry: MaintenanceEntry }>(`/maintenance/${id}/finish`, { method: "POST" }),
  deleteMaintenance: (id: number) => request<void>(`/maintenance/${id}`, { method: "DELETE" }),
  deepSeekBalance: () => request<ProviderBalance>("/provider-balances/deepseek"),
  openAiBalance: () => request<ProviderBalance>("/provider-balances/openai"),
  twoCaptchaBalance: () => request<ProviderBalance>("/2captcha"),
  antiCaptchaBalance: () => request<ProviderBalance>("/anticaptcha"),
  paymentSummary: () => request<{ totalBalance: number; currency: "USDT" }>("/payments/summary"),
  paymentDepositAddresses: (page: number, search = "") => request<{ addresses: AdminDepositAddress[]; total: number; page: number; pageSize: number }>(`/payments?${new URLSearchParams({ page: String(page), ...(search ? { search } : {}) })}`),
  addPaymentWallet: (address: string) => request<{ wallet: AdminDepositAddress }>("/payments", { method: "POST", body: JSON.stringify({ address }) }),
  syncPaymentWalletBalance: (id: number) => request<{ wallet: AdminDepositAddress }>(`/payments/${id}/sync-balance`, { method: "POST" }),
  deletePaymentWallet: (id: number) => request<void>(`/payments/${id}`, { method: "DELETE" }),
  companies: (page: number, filters: { pageSize?: number; name?: string; board?: string; unnamed?: boolean } = {}) => {
    const params: Record<string, string> = { page: String(page), pageSize: String(filters.pageSize ?? 25) };
    if (filters.name) params.name = filters.name;
    if (filters.board) params.board = filters.board;
    if (filters.unnamed) params.unnamed = "true";
    return request<{ companies: AdminCompany[]; pagination: Pagination }>(`/companies?${new URLSearchParams(params)}`);
  },
  companyBoards: () => request<{ boards: CompanyBoard[] }>("/companies/boards"),
  companyJobs: (id: number, page = 1) =>
    request<{ jobs: CompanyJob[]; pagination: Pagination }>(`/companies/${id}/jobs?page=${page}`),
  createCompany: (payload: CompanyPayload & { board: string; boardId: string }) =>
    request<{ company: AdminCompany }>("/companies", { method: "POST", body: JSON.stringify(payload) }),
  updateCompany: (id: number, payload: CompanyPayload) =>
    request<{ company: AdminCompany; jobsNamed: number }>(`/companies/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteCompany: (id: number) =>
    request<{ deleted: boolean; jobsUnlinked: number }>(`/companies/${id}`, { method: "DELETE" }),
  users: () => request<{ users: User[] }>("/users"),
  sendUserMessage: (payload: { recipient: "all" | "user"; userId?: number; title: string; content: string; variant: "info" | "success" | "warning" | "error"; level: "normal" | "important" }) =>
    request<{ sent: number }>("/messages", { method: "POST", body: JSON.stringify(payload) }),
  user: (id: number) => request<UserDetails>(`/users/${id}`),
  userProfile: (userId: number, profileId: number) =>
    request<{ profile: AdminProfileDetails }>(`/users/${userId}/profiles/${profileId}`),
  userProfileResume: async (userId: number, profileId: number) => {
    const token = getAdminToken();
    const response = await fetch(`${base}/users/${userId}/profiles/${profileId}/resume/download`, {
      credentials: "omit",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (response.status === 401) {
      setAdminToken(null);
      window.dispatchEvent(new Event("admin:unauthorized"));
    }
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || "Unable to download resume.");
    }
    return response.blob();
  },
  userPayments: (id: number, page: number, type?: CreditTransactionType) => request<{
    payments: {
      id: number; type: CreditTransactionType; amount: number; balanceAfter: number; network: "erc20" | "bep20" | null;
      txHash: string | null; status: string | null; createdAt: string; creditedAt: string | null; adminName: string | null;
    }[];
    summary: { type: CreditTransactionType; count: number; credited: number; debited: number; net: number }[];
    total:number; page:number; pageSize:number;
  }>(`/users/${id}/payments?page=${page}${type ? `&type=${type}` : ""}`),
  userAccessEvents: (id: number, page: number) => request<UserAccessHistory>(`/users/${id}/access-events?page=${page}`),
  userCustomPrompts: (id: number) => request<UserCustomPrompts>(`/users/${id}/custom-prompts`),
  userUrlSubmissions: (id: number, page: number) => request<{
    submissions: UserUrlSubmission[]; total: number; page: number; pageSize: number;
  }>(`/users/${id}/url-submissions?page=${page}`),
  userUrlSubmissionFile: async (userId: number, submissionId: number, kind: UrlSubmissionFileKind) => {
    const token = getAdminToken();
    const response = await fetch(`${base}/users/${userId}/url-submissions/${submissionId}/download/${kind}`, {
      credentials: "omit",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (response.status === 401) {
      setAdminToken(null);
      window.dispatchEvent(new Event("admin:unauthorized"));
    }
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || "Unable to download the URL list.");
    }
    const fileName = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? `upload-${submissionId}-${kind}.txt`;
    return { blob: await response.blob(), fileName };
  },
  updateUser: (id: number, payload: { name?: string | null; credit?: number; developerApiBalance?: number; isInternal?: boolean; isPremium?: boolean }) =>
    request<{ user: User }>(`/users/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  updateUserPassword: (id: number, password: string) =>
    request<{ success: boolean }>(`/users/${id}/password`, { method: "PATCH", body: JSON.stringify({ password }) }),
  /** Hard delete of the client and everything of theirs. */
  deleteUser: (id: number) => request<{ deleted: ClientDeletionResult }>(`/users/${id}`, { method: "DELETE" }),
  /** Hard delete of one of the client's profiles. */
  deactivateUserProfile: (userId: number, profileId: number) =>
    request<{ profile: { id: number; status: string } }>(`/users/${userId}/profiles/${profileId}/deactivate`, { method: "POST" }),
  deleteUserProfile: (userId: number, profileId: number) =>
    request<{ deleted: ClientDeletionResult }>(`/users/${userId}/profiles/${profileId}`, { method: "DELETE" }),
  setUserStatus: (id: number, status: User["status"]) =>
    request<{ user: User }>(`/users/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  settings: () => request<{ settings: AppConfig[] }>("/settings"),
  llmModels: () => request<LlmModelsResponse>("/llm-models"),
  llmPrompts: () => request<LlmPromptsResponse>("/llm-prompts"),
  updateLlmPrompt: (id: string, content: string) =>
    request<{ id: string; content: string; updatedAt: string | null; changed: boolean }>(`/llm-prompts/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ content }),
    }),
  updateLlmModel: (useCase: string, config: LlmUseCaseConfig) =>
    request<{ config: LlmUseCaseConfig; updatedAt: string }>(`/llm-models/${encodeURIComponent(useCase)}`, {
      method: "PUT",
      body: JSON.stringify(config),
    }),
  createSetting: (payload: Pick<AppConfig, "key" | "value">) =>
    request<{ setting: AppConfig }>("/settings", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateSetting: (key: string, value: string) =>
    request<{ setting: AppConfig }>(`/settings/${encodeURIComponent(key)}`, {
      method: "PUT",
      body: JSON.stringify({ value }),
    }),
  deleteSetting: (key: string) =>
    request<void>(`/settings/${encodeURIComponent(key)}`, { method: "DELETE" }),
  bonusPlans: () => request<{ bonusPlans: BonusPlan[] }>("/bonus-plans"),
  createBonusPlan: (payload: BonusPlanPayload) =>
    request<{ bonusPlan: BonusPlan }>("/bonus-plans", { method: "POST", body: JSON.stringify(payload) }),
  updateBonusPlan: (id: number, payload: BonusPlanPayload) =>
    request<{ bonusPlan: BonusPlan }>(`/bonus-plans/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteBonusPlan: (id: number) =>
    request<{ deleted: boolean }>(`/bonus-plans/${id}`, { method: "DELETE" }),
  apiKeys: () => request<{ apiKeys: ManagedApiKey[] }>("/api-keys"),
  createApiKey: (key: string, value: string) =>
    request<{ apiKey: ManagedApiKey }>("/api-keys", {
      method: "POST",
      body: JSON.stringify({ key, value }),
    }),
  updateApiKey: (key: string, value: string) =>
    request<{ apiKey: ManagedApiKey }>(`/api-keys/${encodeURIComponent(key)}`, {
      method: "PUT",
      body: JSON.stringify({ value }),
    }),
  deleteApiKey: (key: string) =>
    request<{ apiKey: ManagedApiKey }>(`/api-keys/${encodeURIComponent(key)}`, { method: "DELETE" }),
  googleApps: () => request<{ apps: GoogleApp[]; clientApiUrl: string | null }>("/google-apps"),
  createGoogleApp: (payload: GoogleAppPayload) =>
    request<{ app: GoogleApp }>("/google-apps", { method: "POST", body: JSON.stringify(payload) }),
  updateGoogleApp: (id: number, payload: GoogleAppPayload) =>
    request<{ app: GoogleApp }>(`/google-apps/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteGoogleApp: (id: number) => request<{ deleted: boolean }>(`/google-apps/${id}`, { method: "DELETE" }),
  checkGoogleAppTokens: (id: number) =>
    request<{ check: GoogleAppTokenCheck }>(`/google-apps/${id}/check-tokens`, { method: "POST" }),
  /** Applications > Proxies: the common list every user can choose from. */
  commonProxies: () => request<{ proxies: ProxyView[]; settings: ProxySettings }>("/proxies/common"),
  /** Saves the proxy, then runs the full check on it (about 15 seconds). */
  createCommonProxy: (payload: ProxyPayload) =>
    request<{ proxy: ProxyView; test: ProxyCheck }>("/proxies/common", { method: "POST", body: JSON.stringify(payload) }),
  /** test: the new check when the type, address or login changed, otherwise null. */
  updateCommonProxy: (id: number, payload: Partial<ProxyPayload>) =>
    request<{ proxy: ProxyView; test: ProxyCheck | null }>(`/proxies/common/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  testCommonProxy: (id: number) =>
    request<{ proxy: ProxyView; test: ProxyCheck }>(`/proxies/common/${id}/test`, { method: "POST" }),
  /** Starts a check of every common proxy that is on; the results arrive on the list. */
  testAllCommonProxies: () => request<{ started: number }>("/proxies/common/test-all", { method: "POST" }),
  /** 409 (ApiError, body.code "proxy_in_use", body.profiles) while profiles depend on it, unless force. */
  deleteCommonProxy: (id: number, force = false) =>
    request<{ changedProfileIds: number[] }>(`/proxies/common/${id}${force ? "?force=1" : ""}`, { method: "DELETE" }),
  /** Checks typed-in values; nothing is stored. id: the common proxy being edited, so its stored
   * password is used when none is sent. */
  testProxyValues: (payload: Omit<ProxyPayload, "name" | "enabled" | "concurrentCount"> & { id?: number }) =>
    request<ProxyCheck>("/proxies/test", { method: "POST", body: JSON.stringify(payload) }),
  userProxies: (page: number, filters: UserProxyFilters = {}) =>
    request<{ proxies: UserProxy[]; total: number; page: number; pageSize: number; counts: UserProxyCounts }>(`/proxies/users?${new URLSearchParams({
      page: String(page),
      ...(filters.userId ? { userId: String(filters.userId) } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.eligibility ? { eligibility: filters.eligibility } : {}),
      ...(filters.protocol ? { protocol: filters.protocol } : {}),
      ...(filters.blocked !== undefined ? { blocked: String(filters.blocked) } : {}),
      ...(filters.q ? { q: filters.q } : {}),
    })}`),
  setUserProxyBlocked: (id: number, blocked: boolean) =>
    request<{ proxy: UserProxy }>(`/proxies/users/${id}`, { method: "PATCH", body: JSON.stringify({ blocked }) }),
  testUserProxy: (id: number) =>
    request<{ proxy: UserProxy; test: ProxyCheck }>(`/proxies/users/${id}/test`, { method: "POST" }),
  /** One user's proxies and the proxy setting of each of their profiles. */
  userProxiesByUser: (userId: number) =>
    request<{ proxies: UserProxy[]; profiles: ProfileProxySetting[] }>(`/proxies/users/by-user/${userId}`),
  emailTemplates: () =>
    request<{ emailTemplates: EmailTemplate[] }>("/email-templates"),
  faqs: () => request<{ faqs: ManagedFaq[] }>("/faqs"),
  createFaq: (payload: Omit<ManagedFaq, "id" | "dateTime">) =>
    request<{ faq: ManagedFaq }>("/faqs", { method: "POST", body: JSON.stringify(payload) }),
  updateFaq: (id: number, payload: Omit<ManagedFaq, "id" | "dateTime">) =>
    request<{ faq: ManagedFaq }>(`/faqs/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteFaq: (id: number) => request<{ deleted: boolean }>(`/faqs/${id}`, { method: "DELETE" }),
  helpContent: (scope: "public" | "private") => request<{ content: string; updatedAt: string | null }>(`/help-content?scope=${scope}`),
  updateHelpContent: (scope: "public" | "private", content: string) =>
    request<{ content: string; updatedAt: string }>("/help-content", { method: "PUT", body: JSON.stringify({ scope, content }) }),
  createEmailTemplate: (payload: EmailTemplatePayload) =>
    request<{ emailTemplate: EmailTemplate }>("/email-templates", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateEmailTemplate: (id: number, payload: EmailTemplatePayload) =>
    request<{ emailTemplate: EmailTemplate }>(`/email-templates/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteEmailTemplate: (id: number) =>
    request<void>(`/email-templates/${id}`, { method: "DELETE" }),
};

export type SupportMessageLevel = "normal" | "important";
export interface SupportMessage {
  id: number;
  userId: number;
  adminUserId: number | null;
  category: "payment" | "bug" | "feedback" | "other";
  title: string;
  content: string;
  attachments: { storageKey: string; fileName: string; mimeType: string; size: number }[];
  dateTime: string;
  isRead: boolean;
  replyId: number | null;
  /** Replies only: "important" ones open in a dialog on the user's next sign-in / app load. */
  level: SupportMessageLevel;
  /** When the user dismissed the important-reply dialog. */
  seenAt: string | null;
  userName: string | null;
  userEmail: string | null;
}
