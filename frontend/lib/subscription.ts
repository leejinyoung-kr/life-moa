// ── 라벨맵 (코드 ↔ 화면 표시) ────────────────────────────────────
// 카테고리 · 결제수단 라벨과 선택지는 코드 관리(subscription · pay_method)에서 읽는다 — subscriptions/page.tsx
import type { SubscriptionCycle, SubscriptionStatus } from '@/api/subscription';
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
