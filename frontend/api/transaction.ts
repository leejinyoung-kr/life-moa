// transaction — 서버와 주고받는 모양 · 호출 함수

import { api } from '@/lib/api';
import type { ImportResult, Paginated } from './common';
import { paths, withQuery } from './paths';

export type TransactionType = 'income' | 'expense' | 'transfer';

// 자산이동(transfer) 누적 대상 — 거래 저장 시 지정하면 대상 잔액에 자동 반영됨
export type TransferTarget = 'saving' | 'investment';

export interface Transaction {
  id: number;
  type: TransactionType;
  date: string; // YYYY-MM-DD
  title: string;
  category: string; // 코드
  amount: number;
  payMethod: string;
  memo: string | null;
  recurringScheduleId: number | null; // 자동이체 설정으로 생성된 회차면 그 설정 id
  subscriptionId: number | null; // 구독 결제일이 지나 자동 등록된 내역이면 그 구독 id
  targetType: TransferTarget | null; // 자산이동 누적 대상 종류 (transfer 전용)
  targetId: number | null; // 자산이동 누적 대상 id
}

export interface TransactionSummary {
  month: string | null;
  income: number;
  expense: number;
  transfer: number;
  realSpend: number;
  balance: number;
}

export interface TrendBucket {
  month: string;
  label: string;
  total: number;
}

// 한 달 지출 대분류 상위 5 — ratio 는 그 달 지출 전체 대비 0 ~ 1
export interface CategoryTop {
  month: string;
  months: string[]; // 지출이 있는 달(이번 달 제외, 최근 순) — 달 선택 목록
  total: number;
  items: { code: string; label: string; amount: number; ratio: number }[];
}

// 가계부 목록 한 쪽 + 그 조건의 합계
export type TransactionPage = Paginated<Transaction> & { sumIncome: number; sumExpense: number; sumTransfer: number };

// 가계부 목록 — qs 는 화면이 만든 조회 조건
export function getTransactions(qs: string) {
  return api.get<TransactionPage>(withQuery(paths.transactions.list, qs));
}

// 월 합계 — month 가 비어도 month= 를 보낸다 (빈 값이면 서버가 전체 기간으로 본다, 정리 전과 같게)
export function getTransactionSummary(month: string) {
  return api.get<TransactionSummary>(withQuery(paths.transactions.summary, new URLSearchParams({ month })));
}

// 월별 추이
export function getMonthlyTrend(month: string) {
  return api.get<TrendBucket[]>(withQuery(paths.transactions.monthlyTrend, new URLSearchParams({ month })));
}

// 분류별 상위
export function getCategoryTop(month: string) {
  return api.get<CategoryTop>(withQuery(paths.transactions.categoryTop, new URLSearchParams({ month })));
}

// 가계부 항목 추가
export function createTransaction(body: object) {
  return api.post(paths.transactions.list, body);
}

// 가계부 항목 고치기
export function updateTransaction(id: number, body: object) {
  return api.put(paths.transactions.one(id), body);
}

// 가계부 항목 지우기
export function deleteTransaction(id: number) {
  return api.del(paths.transactions.one(id));
}

// 가계부 항목 여러 개 지우기
export function deleteTransactions(ids: number[]) {
  return api.del(paths.transactions.bulk, { ids });
}

// 엑셀 가져오기
export function importTransactions(file: File) {
  return api.upload<ImportResult>(paths.transactions.import, file);
}

// 엑셀 내려받기 — qs 는 조회 조건 (없으면 전체)
export function exportTransactions(qs = '') {
  return api.download(withQuery(paths.transactions.export, qs), '가계부.xlsx');
}
