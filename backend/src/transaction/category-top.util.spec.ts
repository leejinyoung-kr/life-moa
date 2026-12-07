import { prevMonth, topParentCategories } from './category-top.util';

// 지난달 지출 카테고리 상위 — 소분류를 대분류로 합치기, 표에 없는 code 는 기타, 상위 n 개 자르기
describe('topParentCategories', () => {
  const cats = [
    { code: 'food', label: '식비', parent_code: null },
    { code: 'food_dining', label: '외식', parent_code: 'food' },
    { code: 'food_cafe', label: '카페·간식', parent_code: 'food' },
    { code: 'living', label: '생활비', parent_code: null },
    { code: 'living_daily', label: '생필품', parent_code: 'living' },
    { code: 'etc', label: '기타', parent_code: null },
    { code: 'etc_fee', label: '수수료', parent_code: 'etc' },
    { code: 'orphan_sub', label: '고아', parent_code: 'gone' },
  ];

  it('소분류 합계를 대분류로 합쳐 큰 순서로 돌려준다', () => {
    const res = topParentCategories(
      [
        { category: 'food_dining', amount: 30000 },
        { category: 'food_cafe', amount: 10000 },
        { category: 'living_daily', amount: 50000 },
      ],
      cats,
    );
    expect(res.total).toBe(90000);
    expect(res.items).toEqual([
      { code: 'living', label: '생활비', amount: 50000, ratio: 50000 / 90000 },
      { code: 'food', label: '식비', amount: 40000, ratio: 40000 / 90000 },
    ]);
  });

  it('대분류 code 가 바로 들어 있으면 그 대분류로 센다', () => {
    const res = topParentCategories(
      [
        { category: 'food', amount: 5000 },
        { category: 'food_dining', amount: 5000 },
      ],
      cats,
    );
    expect(res.items).toEqual([
      { code: 'food', label: '식비', amount: 10000, ratio: 1 },
    ]);
  });

  it('표에 없는 code 와 대분류를 못 찾는 소분류는 기타 대분류에 합친다', () => {
    const res = topParentCategories(
      [
        { category: 'etc_fee', amount: 1000 },
        { category: 'deleted_code', amount: 2000 },
        { category: 'orphan_sub', amount: 3000 },
      ],
      cats,
    );
    expect(res.items).toEqual([
      { code: 'etc', label: '기타', amount: 6000, ratio: 1 },
    ]);
  });

  it('기타 대분류가 표에 없어도 「기타」 로 보인다', () => {
    const res = topParentCategories(
      [{ category: 'deleted_code', amount: 2000 }],
      [],
    );
    expect(res.items).toEqual([
      { code: 'etc', label: '기타', amount: 2000, ratio: 1 },
    ]);
  });

  it('상위 n 개만 자르고, 비율은 자른 것까지 포함한 전체 대비다', () => {
    const many = Array.from({ length: 7 }, (_, i) => ({
      code: `p${i}`,
      label: `분류${i}`,
      parent_code: null,
    }));
    const res = topParentCategories(
      many.map((c, i) => ({ category: c.code, amount: (i + 1) * 1000 })),
      many,
    );
    expect(res.total).toBe(28000);
    expect(res.items.map((i) => i.code)).toEqual([
      'p6',
      'p5',
      'p4',
      'p3',
      'p2',
    ]);
    expect(res.items[0].ratio).toBeCloseTo(7000 / 28000);
  });

  it('소수 금액을 더해도 같은 합계는 같게 보고 code 순으로 둔다', () => {
    const res = topParentCategories(
      [
        { category: 'living_daily', amount: 200.08 },
        { category: 'food_dining', amount: 100.01 },
        { category: 'food_cafe', amount: 100.07 },
      ],
      cats,
    );
    expect(res.items.map((i) => [i.code, i.amount])).toEqual([
      ['food', 200.08],
      ['living', 200.08],
    ]);
    expect(res.total).toBe(400.16);
  });

  it('지출이 없으면 빈 목록', () => {
    expect(topParentCategories([], cats)).toEqual({ total: 0, items: [] });
  });
});

describe('prevMonth', () => {
  it('바로 전 달 — 1월이면 전년 12월', () => {
    expect(prevMonth('2027-01')).toBe('2026-12');
    expect(prevMonth('2026-12')).toBe('2026-11');
  });
});
