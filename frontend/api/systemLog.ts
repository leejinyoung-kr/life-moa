// systemLog — 서버와 주고받는 모양 · 호출 함수

import { api } from '@/lib/api';
import { paths, withQuery } from './paths';

export type LogLevel = 'info' | 'warn' | 'error';

export type LogCategory = 'recurring_buy' | 'recurring_tx' | 'cron' | 'asset' | 'file' | 'security' | 'notification';

export interface SystemLog {
  id: number;
  user_id: number | null;
  level: LogLevel;
  category: LogCategory;
  message: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

// 시스템 로그 목록 — qs 는 화면이 만든 조회 조건
export function getSystemLogs(qs: string) {
  return api.get<{ items: SystemLog[]; total: number }>(withQuery(paths.systemLogs, qs));
}
