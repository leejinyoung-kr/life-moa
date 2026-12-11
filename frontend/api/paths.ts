// 이 앱이 부르는 백엔드 API 경로 전체 — 기본 주소는 lib/api.ts. 경로 문자열은 이 파일에만 쓴다 (young-core spec/structure.md 2절)

// 백엔드 API 앞머리 — 로그인 화면은 백엔드 주소 + 이것으로 직접 연다
export const API_PREFIX = '/api/v1';

export const paths = {
  auth: {
    refresh: '/auth/refresh',
    logout: '/auth/logout',
    google: '/auth/google',
    devLogin: '/auth/dev-login',
    demo: '/auth/demo',
    emailRequest: '/auth/email/request',
    emailVerify: '/auth/email/verify',
    me: '/auth/me',
  },
  settings: '/settings',
  search: '/search',
  dashboard: {
    summary: '/dashboard/summary',
    cashflowForecast: '/dashboard/cashflow-forecast',
    deadlines: '/dashboard/deadlines',
  },
  assets: {
    summary: '/assets/summary',
    trend: '/assets/trend',
  },
  transactions: {
    list: '/transactions',
    one: (id: number) => `/transactions/${id}`,
    bulk: '/transactions/bulk',
    summary: '/transactions/summary',
    monthlyTrend: '/transactions/monthly-trend',
    categoryTop: '/transactions/category-top',
    import: '/transactions/import',
    export: '/transactions/export',
  },
  transactionFavorites: {
    list: '/transaction-favorites',
    one: (id: number) => `/transaction-favorites/${id}`,
    order: '/transaction-favorites/order',
  },
  recurringSchedules: {
    list: '/recurring-schedules',
    one: (id: number) => `/recurring-schedules/${id}`,
    toggle: (id: number) => `/recurring-schedules/${id}/toggle`,
  },
  savings: {
    list: '/savings',
    one: (id: number) => `/savings/${id}`,
    bulk: '/savings/bulk',
    summary: '/savings/summary',
  },
  subscriptions: {
    list: '/subscriptions',
    one: (id: number) => `/subscriptions/${id}`,
    summary: '/subscriptions/summary',
  },
  categories: {
    list: '/categories',
    one: (id: number) => `/categories/${id}`,
    seed: '/categories/seed',
  },
  calendar: {
    list: '/calendar',
    one: (id: number) => `/calendar/${id}`,
    bulk: '/calendar/bulk',
  },
  credentials: {
    list: '/credentials',
    one: (id: number) => `/credentials/${id}`,
    reveal: (id: number) => `/credentials/${id}/reveal`,
    totp: (id: number) => `/credentials/${id}/totp`,
    backupCodes: (id: number) => `/credentials/${id}/backup-codes`,
    bulk: '/credentials/bulk',
    template: '/credentials/template',
    import: '/credentials/import',
    export: '/credentials/export',
  },
  files: {
    list: '/files',
    one: (id: number) => `/files/${id}`,
    url: (id: number) => `/files/${id}/url`,
    text: (id: number) => `/files/${id}/text`,
    search: '/files/search',
    upload: '/files/upload',
    folders: '/files/folders',
    folder: (id: number) => `/files/folders/${id}`,
    zip: '/files/zip',
    zipSummary: '/files/zip/summary',
    clear: '/files/clear',
    clearSummary: '/files/clear/summary',
  },
  notifications: {
    list: '/notifications',
    read: (id: number) => `/notifications/${id}/read`,
    readAll: '/notifications/read-all',
    unreadCount: '/notifications/unread-count',
    bulk: '/notifications/bulk',
  },
  security: {
    vault: '/security/vault',
    vaultSetup: '/security/vault/setup',
    vaultDisable: '/security/vault/disable',
    vaultUnlock: '/security/vault/unlock',
    sessions: '/security/sessions',
    revokeSession: (id: number) => `/security/sessions/${id}/revoke`,
    revokeAllSessions: '/security/sessions/revoke-all',
    accessLogs: '/security/access-logs',
  },
  systemLogs: '/system-logs',
  push: {
    publicKey: '/push/public-key',
    subscribe: '/push/subscribe',
    unsubscribe: '/push/unsubscribe',
    test: '/push/test',
  },
  backup: {
    exportCredentials: '/export/credentials',
    exportAll: '/export/backup',
    importCredentials: '/import/credentials',
  },
};

// 경로 + 조회 조건 — 빈 값(undefined · null · '')은 빼고, 남은 게 없으면 경로만. 문자열은 화면이 만든 조회 조건 그대로
export function withQuery(
  path: string,
  query: Record<string, string | number | null | undefined> | URLSearchParams | string,
): string {
  const params =
    typeof query === 'string' || query instanceof URLSearchParams
      ? query
      : new URLSearchParams(
          Object.entries(query)
            .filter(([, v]) => v !== undefined && v !== null && v !== '')
            .map(([k, v]) => [k, String(v)]),
        );
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}
