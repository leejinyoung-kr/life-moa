import { Prisma } from '@prisma/client';
import { SubscriptionCronService } from './subscription-cron.service';
import { ExchangeRateService } from '../exchange-rate/exchange-rate.service';

// 구독 결제일 넘기기 + 가계부 자동 등록 — 오늘까지의 결제일마다 지출 내역, 지운 내역은 다시 만들지 않음, USD 환산 · 구독 메모 옮기기
describe('SubscriptionCronService.rollForwardPastDue', () => {
  let subs: any[];
  let txs: any[];
  let prisma: any;
  let exchangeRate: { getExchangeRate: jest.Mock };
  const svc = () =>
    new SubscriptionCronService(
      prisma,
      exchangeRate as unknown as ExchangeRateService,
    );
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  // 조건 비교 — Date · Decimal 은 값으로
  const same = (a: any, b: any) =>
    a instanceof Date || a instanceof Prisma.Decimal
      ? String(a.valueOf()) === String(b?.valueOf())
      : a === b;

  function sub(over: Record<string, any> = {}) {
    const { amount, ...rest } = over;
    subs.push({
      id: subs.length + 1,
      user_id: 1,
      name: '유튜브 프리미엄',
      memo: null,
      currency: 'KRW',
      pay_method: 'shinhan_card',
      auto_ledger: true,
      cycle: 'monthly',
      status: 'active',
      next_payment_date: d('2026-10-21'),
      billing_day: 21,
      created_at: new Date('2026-01-01T00:00:00Z'),
      deleted_at: null,
      ...rest,
      amount: new Prisma.Decimal(amount ?? 14900),
    });
  }

  beforeEach(() => {
    // KST 2026-10-21 08:00 — 결제일 당일 아침
    jest.useFakeTimers().setSystemTime(new Date('2026-10-20T23:00:00Z'));
    subs = [];
    txs = [];
    exchangeRate = { getExchangeRate: jest.fn(async () => 1385.5) };
    prisma = {
      subscription: {
        findMany: jest.fn(async ({ where }: any) =>
          subs.filter(
            (s) =>
              s.deleted_at == null &&
              s.status !== 'paused' &&
              s.next_payment_date < where.next_payment_date.lt,
          ),
        ),
        // 조건부 갱신 — where 의 값이 모두 지금 행과 같을 때만 바꾼다(Date · Decimal 은 값으로 비교)
        findFirst: jest.fn(
          async ({ where }: any) =>
            subs.find((s) =>
              Object.entries(where).every(([k, v]) => same(v, s[k])),
            ) ?? null,
        ),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const row = subs.find((s) =>
            Object.entries(where).every(([k, v]) => same(v, s[k])),
          );
          if (!row) return { count: 0 };
          Object.assign(row, data);
          return { count: 1 };
        }),
      },
      transaction: {
        findMany: jest.fn(async ({ where }: any) =>
          txs.filter(
            (t) =>
              t.subscription_id === where.subscription_id &&
              where.date.in.some((x: Date) => x.getTime() === t.date.getTime()),
          ),
        ),
        createMany: jest.fn(async ({ data }: any) => {
          txs.push(...data);
          return { count: data.length };
        }),
      },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    };
  });
  afterEach(() => jest.useRealTimers());

  // KST 그다음 날 08:00 으로 시계를 옮긴다
  const nextMorning = () =>
    jest.setSystemTime(new Date('2026-10-21T23:00:00Z'));

  it('결제일 당일 아침 — 그 날짜로 지출 내역을 만들고, 결제일은 오늘로 남겨 둔다', async () => {
    sub();
    const res = await svc().rollForwardPastDue();

    expect(txs).toEqual([
      expect.objectContaining({
        user_id: 1,
        type: 'expense',
        date: d('2026-10-21'),
        title: '유튜브 프리미엄',
        category: 'insurance_subscription',
        pay_method: 'shinhan_card',
        memo: null,
        subscription_id: 1,
      }),
    ]);
    expect(txs[0].amount.toNumber()).toBe(14900);
    // 대시보드 D-day · 캘린더 · 체험 배너가 그날 하루 오늘 결제를 보이게
    expect(subs[0].next_payment_date).toEqual(d('2026-10-21'));
    expect(res).toBe('구독 결제일 0건 갱신 · 가계부 1건 추가');
  });

  it('다음 날 아침 — 결제일만 넘기고, 어제 넣은 내역은 다시 만들지 않으며 환율도 조회하지 않는다', async () => {
    sub();
    sub({ name: 'ChatGPT', currency: 'USD', amount: 20 });
    await svc().rollForwardPastDue();
    expect(txs).toHaveLength(2);
    exchangeRate.getExchangeRate.mockClear();
    prisma.transaction.createMany.mockClear();

    nextMorning();
    const res = await svc().rollForwardPastDue();
    expect(prisma.transaction.createMany).not.toHaveBeenCalled();
    expect(exchangeRate.getExchangeRate).not.toHaveBeenCalled();
    expect(subs.map((x) => x.next_payment_date)).toEqual([
      d('2026-11-21'),
      d('2026-11-21'),
    ]);
    expect(res).toBe('구독 결제일 2건 갱신 · 가계부 0건 추가');
  });

  it('체험은 종료일 당일에는 그대로, 다음 날 활성으로 바뀐다', async () => {
    sub({ status: 'trial', auto_ledger: false });
    await svc().rollForwardPastDue();
    expect(subs[0].status).toBe('trial');
    nextMorning();
    await svc().rollForwardPastDue();
    expect(subs[0].status).toBe('active');
    expect(subs[0].next_payment_date).toEqual(d('2026-11-21'));
  });

  // 예전에는 미리 읽은 값으로 id 만 보고 갱신해, 그사이 일시정지한 구독도 지출을 만들고 결제일을 덮어썼다
  it('읽은 뒤 사용자가 구독을 바꿨으면 지출도 만들지 않고 결제일도 넘기지 않는다', async () => {
    sub({ next_payment_date: d('2026-10-20'), billing_day: 20 });
    sub();
    prisma.subscription.findMany.mockImplementationOnce(async () => {
      const snapshot = subs.map((x) => ({ ...x }));
      subs[0].status = 'paused';
      subs[1].status = 'paused';
      return snapshot;
    });
    const res = await svc().rollForwardPastDue();
    expect(txs).toHaveLength(0);
    expect(subs[0].next_payment_date).toEqual(d('2026-10-20'));
    expect(res).toBe('구독 결제일 0건 갱신 · 가계부 0건 추가');
  });

  it('자동 등록을 끈 구독은 지난 결제일만 넘긴다', async () => {
    sub({
      auto_ledger: false,
      next_payment_date: d('2026-10-20'),
      billing_day: 20,
    });
    sub({ auto_ledger: false });
    await svc().rollForwardPastDue();
    expect(txs).toHaveLength(0);
    expect(subs[0].next_payment_date).toEqual(d('2026-11-20'));
    expect(subs[1].next_payment_date).toEqual(d('2026-10-21'));
  });

  it('이미 만든 결제일(지운 내역 포함)은 다시 만들지 않는다', async () => {
    sub({ next_payment_date: d('2026-10-20'), billing_day: 20 });
    txs.push({
      subscription_id: 1,
      date: d('2026-10-20'),
      deleted_at: new Date(),
    });
    await svc().rollForwardPastDue();
    expect(prisma.transaction.createMany).not.toHaveBeenCalled();
    expect(subs[0].next_payment_date).toEqual(d('2026-11-20'));
  });

  it('구독을 등록하기 전 결제일은 만들지 않는다', async () => {
    // 10-21 에 등록하면서 지난 결제일(10-20)을 넣은 경우
    sub({
      next_payment_date: d('2026-10-20'),
      billing_day: 20,
      created_at: new Date('2026-10-20T22:30:00Z'),
    });
    await svc().rollForwardPastDue();
    expect(txs).toHaveLength(0);
    expect(subs[0].next_payment_date).toEqual(d('2026-11-20'));
  });

  it('결제일이 내일이면 아직 만들지 않는다', async () => {
    sub({ next_payment_date: d('2026-10-22'), billing_day: 22 });
    await svc().rollForwardPastDue();
    expect(txs).toHaveLength(0);
    expect(subs[0].next_payment_date).toEqual(d('2026-10-22'));
  });

  it('USD 구독은 그날 환율로 원화 환산하고, 메모에 환율을 적지 않는다', async () => {
    sub({ name: 'ChatGPT', currency: 'USD', amount: 20 });
    await svc().rollForwardPastDue();
    expect(exchangeRate.getExchangeRate).toHaveBeenCalledWith('USD', 'KRW');
    expect(txs[0].amount.toNumber()).toBe(27710);
    expect(txs[0].memo).toBeNull();
  });

  it('구독 메모를 가계부 메모로 옮긴다 (USD 도 환율 없이 메모만)', async () => {
    sub({ memo: '가족 요금제' });
    sub({ name: 'ChatGPT', currency: 'USD', amount: 20, memo: '  업무용  ' });
    await svc().rollForwardPastDue();
    expect(txs.map((t) => t.memo)).toEqual(['가족 요금제', '업무용']);
  });

  it('환율 조회에 실패하면 USD 구독은 내역 · 결제일 모두 그대로 두고, 나머지를 처리한 뒤 실패로 마감한다', async () => {
    exchangeRate.getExchangeRate.mockRejectedValue(new Error('timeout'));
    sub({ next_payment_date: d('2026-10-20'), billing_day: 20 });
    sub({
      name: 'ChatGPT',
      currency: 'USD',
      amount: 20,
      next_payment_date: d('2026-10-20'),
      billing_day: 20,
    });

    await expect(svc().rollForwardPastDue()).rejects.toThrow(
      'USD 구독 1건은 내일 다시',
    );
    expect(txs).toHaveLength(1);
    expect(subs[0].next_payment_date).toEqual(d('2026-11-20'));
    expect(subs[1].next_payment_date).toEqual(d('2026-10-20'));
  });

  it('KRW 구독만 있으면 환율을 조회하지 않는다', async () => {
    sub();
    await svc().rollForwardPastDue();
    expect(exchangeRate.getExchangeRate).not.toHaveBeenCalled();
  });
});
