// subscription — 서버와 주고받는 모양 · 호출 함수

import { api } from '@/lib/api';
import type { Paginated } from './common';
import { paths, withQuery } from './paths';

/**
 * 구독 관리 공통 타입 · 라벨맵 · 옵션.
 * 백엔드 응답 DTO(/subscriptions)와 1:1 대응한다. 포맷 유틸(won/dotDate/daysUntil)은
 * 가계부와 공유하므로 lib/finance 에서 가져다 쓴다.
 */

// ── 타입 ────────────────────────────────────────────────────────
export type SubscriptionCycle = 'monthly' | 'yearly' | 'weekly';

export type SubscriptionStatus = 'active' | 'trial' | 'paused';

export interface Subscription {
  id: number;
  name: string;
  category: string; // 코드
  amount: number;
  currency: 'KRW' | 'USD';
  cycle: SubscriptionCycle;
  status: SubscriptionStatus;
  nextPaymentDate: string; // YYYY-MM-DD
  payMethod: string;
  autoLedger: boolean; // 결제일 당일 오전 8시에 가계부 지출로 자동 등록 (메모도 옮김)
  lastUsedAt: string | null;
  memo: string | null;
}

export interface SubscriptionSummary {
  // 합계의 null — 달러 구독이 있는데 서버가 환율을 받지 못해 모르는 값
  monthlyTotal: number | null;
  yearlyTotal: number | null;
  activeCount: number;
  nextPayment: { days: number; name: string } | null;
  // 체험 종료 임박 배너용 — 첫 체험 구독 (목록 페이징과 무관). 결제일은 항상 존재
  trial: { id: number; name: string; amount: number; cycle: SubscriptionCycle; nextPaymentDate: string } | null;
}

// 구독 전체
export function getAllSubscriptions() {
  return api.get<Subscription[]>(paths.subscriptions.list);
}

// 구독 목록 한 쪽 — qs 는 화면이 만든 조회 조건
export function getSubscriptions(qs: string) {
  return api.get<Paginated<Subscription>>(withQuery(paths.subscriptions.list, qs));
}

// 구독 합계
export function getSubscriptionSummary() {
  return api.get<SubscriptionSummary>(paths.subscriptions.summary);
}

// 구독 추가
export function createSubscription(body: object) {
  return api.post(paths.subscriptions.list, body);
}

// 구독 고치기
export function updateSubscription(id: number, body: object) {
  return api.put(paths.subscriptions.one(id), body);
}

// 구독 지우기
export function deleteSubscription(id: number) {
  return api.del(paths.subscriptions.one(id));
}
