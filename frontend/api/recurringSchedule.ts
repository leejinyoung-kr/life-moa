// recurringSchedule — 서버와 주고받는 모양 · 호출 함수

import { api } from '@/lib/api';
import { paths, withQuery } from './paths';

import type { TransactionType, TransferTarget } from './transaction';

export type RecurringCycle = 'daily' | 'monthly' | 'weekly' | 'yearly';

export type WeekendAdjust = 'none' | 'before' | 'after';

export interface RecurringRule {
  cycle: RecurringCycle;
  /** 매월·매년: 1-31일(그 달의 며칠), 매주: 0(일)~6(토), 매일: 미사용 */
  day: number;
  /** 매년에서만 사용(1-12). 미지정 시 시작일의 월을 그대로 따름 */
  month?: number;
  weekendAdjust: WeekendAdjust;
}

// 자동이체 설정(자동 생성 규칙) — 거래(kind=transaction). GET /recurring-schedules 응답 DTO
export interface RecurringSchedule {
  id: number;
  kind: 'transaction';
  rule: RecurringRule;
  startDate: string; // YYYY-MM-DD
  lastPeriod: string | null;
  active: boolean;
  nextRunDate: string | null; // 다음 실행(생성) 예정일 — 목록 표시용

  txType: TransactionType | null;
  title: string | null;
  category: string | null;
  amount: number | null;
  payMethod: string | null;
  memo: string | null;
  targetType: TransferTarget | null;
  targetId: number | null;
}

// 반복 일정 목록 — kind 로 거른다
export function getRecurringSchedules(kind: string) {
  return api.get<RecurringSchedule[]>(withQuery(paths.recurringSchedules.list, { kind }));
}

// 반복 일정 추가
export function createRecurringSchedule(body: object) {
  return api.post(paths.recurringSchedules.list, body);
}

// 반복 일정 고치기
export function updateRecurringSchedule(id: number, body: object) {
  return api.put(paths.recurringSchedules.one(id), body);
}

// 반복 일정 켜기 · 끄기
export function toggleRecurringSchedule(id: number) {
  return api.patch(paths.recurringSchedules.toggle(id), {});
}

// 반복 일정 지우기
export function deleteRecurringSchedule(id: number) {
  return api.del(paths.recurringSchedules.one(id));
}
