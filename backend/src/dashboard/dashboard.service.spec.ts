import { Prisma } from '@prisma/client';
import { DashboardService } from './dashboard.service';

// cashflowForecast() 의 환율 처리 — 환율을 모르면 그 금액만 null, 나머지는 그대로
describe('DashboardService.cashflowForecast', () => {
  const won = (n: number) => new Prisma.Decimal(n);
  const krwSub = {
    name: '원화 구독',
    amount: won(10000),
    currency: 'KRW',
    cycle: 'monthly',
  };
  const usdSub = {
    name: '달러 구독',
    amount: won(10),
    currency: 'USD',
    cycle: 'monthly',
  };
  const rent = {
    title: '월세',
    amount: won(500000),
    rule: { cycle: 'monthly' },
  };

  function make(subs: unknown[], rate: number | null) {
    const prisma = {
      subscription: { findMany: jest.fn(async () => subs) },
      recurringSchedule: { findMany: jest.fn(async () => [rent]) },
    };
    const exchangeRate = { getRateOrLast: jest.fn(async () => rate) };
    const svc = new DashboardService(
      prisma as never,
      {} as never,
      exchangeRate as never,
      {} as never,
    );
    return { svc, exchangeRate };
  }

  it('환율을 알면 달러 구독을 원화로 더한다', async () => {
    const res = await make([krwSub, usdSub], 1400).svc.cashflowForecast(1);
    expect(res.totalMonthly).toBe(524000);
    expect(res.subscriptions).toEqual({ count: 2, monthly: 24000 });
    expect(res.items.map((i) => i.name)).toEqual([
      '월세',
      '달러 구독',
      '원화 구독',
    ]);
  });

  it('환율을 모르면 달러가 든 금액만 null 이고 나머지는 그대로다', async () => {
    const res = await make([krwSub, usdSub], null).svc.cashflowForecast(1);
    expect(res.totalMonthly).toBeNull();
    expect(res.subscriptions).toEqual({ count: 2, monthly: null });
    expect(res.recurring).toEqual({ count: 1, monthly: 500000 });
    // 금액을 모르는 항목이 카드의 5건 제한에 밀려 숨지 않게 맨 앞에 둔다
    expect(res.items.map((i) => [i.name, i.monthly])).toEqual([
      ['달러 구독', null],
      ['월세', 500000],
      ['원화 구독', 10000],
    ]);
  });

  it('달러 구독이 없으면 환율을 조회하지 않는다', async () => {
    const { svc, exchangeRate } = make([krwSub], null);
    expect((await svc.cashflowForecast(1)).totalMonthly).toBe(510000);
    expect(exchangeRate.getRateOrLast).not.toHaveBeenCalled();
  });
});
