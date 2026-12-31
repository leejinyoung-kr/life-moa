import type { AssetType, InvestmentInfo } from '@/api/asset';
import { dateTime } from './date';

// 투자 줄 보조 글자 — 주식모아에서 받은 시각 · 빠진 시세 (어디서 받는지는 페이지 부제목에 적는다)
export function investmentSubText(info: InvestmentInfo | null): string {
  if (!info) return '';
  const missing = info.priceMissing || info.fxMissing ? ' (일부 시세 없음)' : '';
  return `${dateTime(info.fetchedAt)} 기준${missing}`;
}

// ── 라벨/색상맵 ──────────────────────────────────────────────────
export const ASSET_TYPE_LABEL: Record<AssetType, string> = {
  cash: '현금',
  savings: '예적금',
  investment: '투자',
};

// 자산 구성 띠/점 색 — 금액 부호가 없는 자리라 강조색(초록)의 진하기로 구분한다
export const ASSET_TYPE_COLOR: Record<AssetType, string> = {
  cash: 'color-mix(in srgb, var(--accent) 35%, transparent)',
  savings: 'var(--accent)',
  investment: 'var(--accent-dark)',
};

// 자산 구성 표시 순서
export const ASSET_TYPE_ORDER: AssetType[] = ['cash', 'savings', 'investment'];

// 자산 구성 줄 이름
export const BY_TYPE_NAME: Record<AssetType, string> = {
  cash: '현금성 자산',
  savings: '예적금',
  investment: '투자',
};
