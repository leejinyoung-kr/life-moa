// 「11/25 00:50」 — 한국 시각. 휴대폰 한 줄에 들어가게 짧게 쓴다
import type { AssetType, InvestmentInfo } from '@/api/asset';
function monthDayTime(iso: string): string {
  const k = new Date(new Date(iso).getTime() + 9 * 60 * 60_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${k.getUTCMonth() + 1}/${k.getUTCDate()} ${p(k.getUTCHours())}:${p(k.getUTCMinutes())}`;
}

// 투자 줄 보조 글자 — 주식모아에서 받은 시각 · 빠진 시세 (어디서 받는지는 페이지 부제목에 적는다)
export function investmentSubText(info: InvestmentInfo | null): string {
  if (!info) return '';
  const missing = info.priceMissing || info.fxMissing ? ' (일부 시세 없음)' : '';
  return `${monthDayTime(info.fetchedAt)} 기준${missing}`;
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
