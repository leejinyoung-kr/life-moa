// dashboard — 서버와 주고받는 모양 · 호출 함수

import { api } from '@/lib/api';
import { paths } from './paths';

import type { TransactionType } from './transaction';

export type DashboardEvType = 'pay' | 'due' | 'exp' | 'task';

export interface Summary {
  stats: { income: number; expense: number; netWorth: number; activeSubs: number; trialSubs: number };
  recent: { type: TransactionType; title: string; amount: number; date: string }[];
  upcoming: { type: DashboardEvType; title: string; date: string }[];
}

// 금액의 null — 달러 구독이 있는데 서버가 환율을 받지 못해 모르는 값
export interface Forecast {
  totalMonthly: number | null;
  subscriptions: { count: number; monthly: number | null };
  recurring: { count: number; monthly: number };
  items: {
    name: string;
    kind: 'subscription' | 'recurring';
    cycle: string;
    amount: number;
    currency: 'KRW' | 'USD';
    monthly: number | null;
  }[];
}

export type DeadlineKind = 'saving' | 'subscription' | 'task';

export interface Deadline {
  kind: DeadlineKind;
  title: string;
  date: string;
  dday: number;
}

// 대시보드 요약
export function getDashboardSummary() {
  return api.get<Summary>(paths.dashboard.summary);
}

// 현금 흐름 예측
export function getCashflowForecast() {
  return api.get<Forecast>(paths.dashboard.cashflowForecast);
}

// 다가오는 마감
export function getDeadlines() {
  return api.get<Deadline[]>(paths.dashboard.deadlines);
}
