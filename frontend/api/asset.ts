// asset — 서버와 주고받는 모양 · 호출 함수

import { api } from '@/lib/api';
import { paths } from './paths';

/**
 * 자산 종합 공통 타입 · 라벨/색상맵.
 * 백엔드 응답 DTO(/assets)와 1:1 대응한다. 원화 전체표기 won() 은 lib/finance 와 공유.
 */

// ── 타입 ────────────────────────────────────────────────────────
export type AssetType = 'cash' | 'savings' | 'investment';

export interface AllocationItem {
  type: AssetType;
  amount: number;
  percent: number;
}

export interface ByTypeItem {
  type: AssetType;
  amount: number;
  count: number;
  avgRate: number | null;
}

// 투자 줄 보조 — 주식모아에서 하루 한 번 받은 값 (ADR 0011)
export interface InvestmentInfo {
  fetchedAt: string; // 받은 시각
  quoteAt: string | null; // 값에 든 시세 중 가장 오래된 받은 시각
  netDepositKrw: number; // 원금(순입금)
  priceMissing: boolean;
  fxMissing: boolean;
}

export interface NetWorthSummary {
  totalAssets: number;
  netWorth: number;
  changeAmount: number | null; // 직전 월말 스냅샷이 없으면 null
  changeRate: number | null;
  allocation: AllocationItem[];
  byType: ByTypeItem[];
  investment: InvestmentInfo | null; // 한 번도 받지 않았으면 null
}

export interface TrendPoint {
  month: string;
  label: string;
  netWorth: number;
  current: boolean;
}

// 순자산 요약
export function getNetWorthSummary() {
  return api.get<NetWorthSummary>(paths.assets.summary);
}

// 순자산 추이
export function getAssetTrend() {
  return api.get<TrendPoint[]>(paths.assets.trend);
}
