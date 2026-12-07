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
  monthlyTotal: number;
  yearlyTotal: number;
  activeCount: number;
  nextPayment: { days: number; name: string } | null;
  // 체험 종료 임박 배너용 — 첫 체험 구독 (목록 페이징과 무관). 결제일은 항상 존재
  trial: { id: number; name: string; amount: number; cycle: SubscriptionCycle; nextPaymentDate: string } | null;
}

// ── 라벨맵 (코드 ↔ 화면 표시) ────────────────────────────────────
// 카테고리 · 결제수단 라벨과 선택지는 코드 관리(subscription · pay_method)에서 읽는다 — subscriptions/page.tsx
export const CYCLE_LABEL: Record<SubscriptionCycle, string> = {
  monthly: '월',
  yearly: '년',
  weekly: '주',
};

export const STATUS_LABEL: Record<SubscriptionStatus, string> = {
  active: '활성',
  trial: '체험',
  paused: '일시정지',
};

export const SUB_CURRENCY_LABEL: Record<'KRW' | 'USD', string> = {
  KRW: 'KRW ₩',
  USD: 'USD $',
};
