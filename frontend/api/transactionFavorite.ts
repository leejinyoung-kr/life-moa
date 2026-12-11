// transactionFavorite — 서버와 주고받는 모양 · 호출 함수

import { api } from '@/lib/api';
import { paths } from './paths';

// 거래 즐겨찾기 — 수입/지출만, 날짜 없이 저장해 두고 오늘 날짜로 불러온다
export interface TransactionFavorite {
  id: number;
  type: 'income' | 'expense';
  title: string;
  category: string; // 코드
  amount: number;
  payMethod: string;
  memo: string | null;
}

// 즐겨찾기 목록
export function getTransactionFavorites() {
  return api.get<TransactionFavorite[]>(paths.transactionFavorites.list);
}

// 즐겨찾기 추가
export function createTransactionFavorite(body: object) {
  return api.post(paths.transactionFavorites.list, body);
}

// 즐겨찾기 고치기
export function updateTransactionFavorite(id: number, body: object) {
  return api.put(paths.transactionFavorites.one(id), body);
}

// 즐겨찾기 지우기
export function deleteTransactionFavorite(id: number) {
  return api.del(paths.transactionFavorites.one(id));
}

// 즐겨찾기 순서 저장
export function reorderTransactionFavorites(ids: number[]) {
  return api.put(paths.transactionFavorites.order, { ids });
}
