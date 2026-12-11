/**
 * React Query 쿼리 키 팩토리.
 * 키를 한 곳에 모아 무효화(invalidateQueries) 시 오타·불일치를 막는다.
 * 사용: useApiQuery(qk.credentials.list(), () => getCredentials(qs))
 *      invalidate(qk.credentials.all)  // 계정 관련 전체 무효화
 */
export const qk = {
  dashboard: {
    summary: () => ['dashboard', 'summary'] as const,
    forecast: () => ['dashboard', 'forecast'] as const,
    deadlines: () => ['dashboard', 'deadlines'] as const,
  },
  settings: {
    all: ['settings'] as const,
    detail: () => ['settings'] as const,
  },
  credentials: {
    all: ['credentials'] as const,
    list: (params?: unknown) => ['credentials', 'list', params ?? null] as const,
    backupCodes: (id: number) => ['credentials', id, 'backup-codes'] as const,
  },
  transactions: {
    all: ['transactions'] as const,
    list: (params?: unknown) => ['transactions', 'list', params ?? null] as const,
    summary: (month?: string) => ['transactions', 'summary', month ?? null] as const,
    monthlyTrend: (month?: string) => ['transactions', 'trend', month ?? null] as const,
    categoryTop: (month: string) => ['transactions', 'category-top', month] as const,
  },
  transactionFavorites: {
    all: ['transaction-favorites'] as const,
    list: () => ['transaction-favorites', 'list'] as const,
  },
  savings: { all: ['savings'] as const, list: (params?: unknown) => ['savings', 'list', params ?? null] as const },
  recurringSchedules: {
    all: ['recurring-schedules'] as const,
    list: (kind?: 'transaction') => ['recurring-schedules', 'list', kind ?? null] as const,
  },
  subscriptions: {
    all: ['subscriptions'] as const,
    list: (params?: unknown) => ['subscriptions', 'list', params ?? null] as const,
  },
  assets: { all: ['assets'] as const, networth: () => ['assets', 'networth'] as const },
  calendar: { all: ['calendar'] as const, list: (month?: string) => ['calendar', month ?? null] as const },
  notifications: {
    all: ['notifications'] as const,
    list: (params?: unknown) => ['notifications', 'list', params ?? null] as const,
    unread: () => ['notifications', 'unread'] as const,
  },
  files: {
    all: ['files'] as const,
    list: (folderId?: number) => ['files', folderId ?? 'root'] as const,
    search: (q: string) => ['files', 'search', q] as const,
  },
  security: {
    all: ['security'] as const,
    sessions: () => ['security', 'sessions'] as const,
    accessLogs: (limit: number) => ['security', 'access-logs', limit] as const,
    vault: () => ['security', 'vault'] as const,
  },
  categories: { all: ['categories'] as const },
  systemLogs: {
    all: ['system-logs'] as const,
    list: (params?: unknown) => ['system-logs', 'list', params ?? null] as const,
  },
} as const;
