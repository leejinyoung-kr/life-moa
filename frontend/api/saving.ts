// saving — 서버와 주고받는 모양 · 호출 함수

import { api } from '@/lib/api';
import type { Paginated } from './common';
import { paths, withQuery } from './paths';

export type SavingType = 'savings' | 'deposit' | 'subscription' | 'etc';

export interface Saving {
  id: number;
  bank: string;
  name: string;
  type: SavingType;
  interestRate: number;
  monthlyAmount: number;
  startDate: string;
  maturityDate: string | null;
  balance: number;
  memo: string | null;
}

export interface SavingSummary {
  totalBalance: number;
  monthlyDeposit: number;
  avgRate: number;
  maturityNear: number;
}

// 예적금 전체 (이체 대상 고르기용)
export function getAllSavings() {
  return api.get<Saving[]>(paths.savings.list);
}

// 예적금 목록 한 쪽 — qs 는 화면이 만든 조회 조건
export function getSavings(qs: string) {
  return api.get<Paginated<Saving>>(withQuery(paths.savings.list, qs));
}

// 예적금 합계
export function getSavingSummary() {
  return api.get<SavingSummary>(paths.savings.summary);
}

// 예적금 추가
export function createSaving(body: object) {
  return api.post(paths.savings.list, body);
}

// 예적금 고치기
export function updateSaving(id: number, body: object) {
  return api.put(paths.savings.one(id), body);
}

// 예적금 지우기
export function deleteSaving(id: number) {
  return api.del(paths.savings.one(id));
}

// 예적금 여러 개 지우기
export function deleteSavings(ids: number[]) {
  return api.del(paths.savings.bulk, { ids });
}
