// 카테고리 상위 집계에 쓰는 카테고리 표 한 줄
export interface CategoryRow {
  code: string;
  label: string;
  parent_code: string | null;
}

// 대분류 하나의 합계 — ratio 는 그 달 지출 전체(상위 밖 포함) 대비 0 ~ 1
export interface CategoryTopItem {
  code: string;
  label: string;
  amount: number;
  ratio: number;
}

// 표에 없는 code(옛 값 · 지운 분류)를 모으는 대분류 — 시드의 「기타」 대분류와 같은 code 라 한 줄로 합쳐진다
export const UNKNOWN_PARENT = 'etc';

// 소분류별 지출 합계를 대분류로 다시 더해 큰 순서로 limit 개 — 같은 금액이면 카테고리 표 순서를 따르지 않고 code 순(결과가 늘 같게)
export function topParentCategories(
  sums: { category: string; amount: number }[],
  categories: CategoryRow[],
  limit = 5,
): { total: number; items: CategoryTopItem[] } {
  const byCode = new Map(categories.map((c) => [c.code, c]));
  // 금액은 소수 둘째 자리(Decimal(15,2))까지라 전 단위 정수로 더한다 — 소수로 더하면 100.01 + 100.07 이 200.08 보다 작아져 순위가 바뀐다
  const totals = new Map<string, number>();
  let total = 0;
  for (const { category, amount } of sums) {
    const row = byCode.get(category);
    // 소분류면 대분류로, 대분류 code 가 바로 들어 있으면 그대로. 대분류를 표에서 못 찾으면 기타로
    const parent = row ? (row.parent_code ?? row.code) : UNKNOWN_PARENT;
    const key = byCode.has(parent) ? parent : UNKNOWN_PARENT;
    const cents = Math.round(amount * 100);
    totals.set(key, (totals.get(key) ?? 0) + cents);
    total += cents;
  }
  const items = [...totals.entries()]
    .filter(([, cents]) => cents > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([code, cents]) => ({
      code,
      label: byCode.get(code)?.label ?? '기타',
      amount: cents / 100,
      ratio: total > 0 ? cents / total : 0,
    }));
  return { total: total / 100, items };
}

// 'YYYY-MM' 의 바로 전 달 'YYYY-MM'
export function prevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
