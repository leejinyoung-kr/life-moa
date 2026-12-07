import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as ExcelJS from 'exceljs';
import { TransactionService } from './transaction.service';

// 거래 내역 — 자산이동(transfer)의 대상 잔액 자동 반영/역반영,
// 수정 시 차액 재반영, 삭제 시 역반영 회귀 테스트.
describe('TransactionService (자산이동 연동)', () => {
  let txs: any[];
  let savings: any[];
  let seq: number;
  let prisma: any;

  const sysLog = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
  const svc = () => new TransactionService(prisma, sysLog as any);
  const dec = (n: number) => new Prisma.Decimal(n);

  function applyData(row: any, data: Record<string, any>) {
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined) continue;
      if (
        v &&
        typeof v === 'object' &&
        ('increment' in v || 'decrement' in v)
      ) {
        const delta = 'increment' in v ? v.increment : v.decrement;
        const deltaDec =
          delta instanceof Prisma.Decimal ? delta : new Prisma.Decimal(delta);
        row[k] = 'increment' in v ? row[k].add(deltaDec) : row[k].sub(deltaDec);
      } else {
        row[k] = v;
      }
    }
  }

  beforeEach(() => {
    txs = [];
    savings = [
      { id: 1, user_id: 1, deleted_at: null, balance: dec(10000) },
      { id: 2, user_id: 1, deleted_at: null, balance: dec(10000) },
    ];
    seq = 1;

    prisma = {
      transaction: {
        findFirst: jest.fn(
          async ({ where }: any) =>
            txs.find(
              (t) =>
                t.id === where.id &&
                t.user_id === where.user_id &&
                t.deleted_at == null,
            ) ?? null,
        ),
        findMany: jest.fn(async ({ where }: any) => {
          if (where?.id?.in) {
            return txs.filter(
              (t) =>
                where.id.in.includes(t.id) &&
                t.user_id === where.user_id &&
                t.deleted_at == null,
            );
          }
          return txs.filter(
            (t) => t.user_id === where.user_id && t.deleted_at == null,
          );
        }),
        create: jest.fn(async ({ data }: any) => {
          const row = { id: seq++, deleted_at: null, ...data };
          txs.push(row);
          return row;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const row = txs.find((t) => t.id === where.id);
          applyData(row, data);
          return row;
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const matched = txs.filter(
            (t) => where.id.in.includes(t.id) && t.user_id === where.user_id,
          );
          for (const row of matched) applyData(row, data);
          return { count: matched.length };
        }),
      },
      saving: {
        updateMany: jest.fn(async ({ where, data }: any) => {
          const matched = savings.filter(
            (s) =>
              s.id === where.id &&
              s.user_id === where.user_id &&
              s.deleted_at == null,
          );
          for (const row of matched) applyData(row, data);
          return { count: matched.length };
        }),
      },
      category: { findMany: jest.fn(async () => []) },
      $queryRaw: jest.fn(async () => []),
      $transaction: jest.fn(async (arg: any) =>
        Array.isArray(arg) ? Promise.all(arg) : arg(prisma),
      ),
    };
  });

  describe('importExcel', () => {
    // 헤더 + 행으로 가계부 양식 .xlsx 를 만든다
    const sheet = async (rows: (string | number)[][]) => {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('가계부');
      ws.addRow([
        '유형',
        '카테고리',
        '내역',
        '결제수단',
        '금액',
        '날짜',
        '메모',
      ]);
      for (const r of rows) ws.addRow(r);
      return Buffer.from(await wb.xlsx.writeBuffer());
    };
    beforeEach(() => {
      prisma.category.findMany = jest.fn(async ({ where }: any) =>
        where.domain === 'pay_method'
          ? [{ code: 'cash', label: '현금' }]
          : [
              { code: 'food_dining', label: '외식' },
              { code: 'a_etc', label: '잡비' },
              { code: 'b_etc', label: '잡비' },
            ],
      );
      prisma.transaction.createMany = jest.fn(async ({ data }: any) => ({
        count: data.length,
      }));
    });

    // 예전에는 1,000행 묶음마다 따로 저장해 뒤 묶음의 너무 긴 값이 앞 묶음만 남긴 채 실패했다
    it('열 한도를 넘는 행은 행 오류로 막고, 저장은 한 트랜잭션으로', async () => {
      const res = await svc().importExcel(
        1,
        await sheet([
          ['지출', '외식', 'x'.repeat(201), '현금', 1000, '2026-06-01', ''],
          ['지출', '외식', '점심', '현금', 1e13, '2026-06-01', ''],
          ['지출', '외식', '점심', '현금', 1000, '2026-06-01', ''],
        ]),
      );
      expect(res.imported).toBe(1);
      expect(res.errors.map((e) => e.row)).toEqual([2, 3]);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    // 예전에는 같은 이름 소분류가 둘이면 Map 이 하나만 남겨 다른 소분류에 넣었다
    it('같은 이름의 카테고리가 여럿이면 그 행을 거부한다', async () => {
      const res = await svc().importExcel(
        1,
        await sheet([['지출', '잡비', '문구', '현금', 1000, '2026-06-01', '']]),
      );
      expect(res.imported).toBe(0);
      expect(res.errors[0].message).toContain('잡비');
    });
  });

  const baseDto = (over: Record<string, any> = {}) => ({
    type: 'transfer',
    date: '2026-06-01',
    title: '이동',
    category: 'transfer',
    amount: 5000,
    ...over,
  });

  describe('create', () => {
    it('saving 대상이면 잔액 증가', async () => {
      await svc().create(
        1,
        baseDto({ targetType: 'saving', targetId: 1 }) as any,
      );
      expect(savings[0].balance.toNumber()).toBe(15000);
    });

    it('investment 대상이면 BadRequest — 투자 계좌는 주식모아로 옮기며 없어졌다', async () => {
      await expect(
        svc().create(
          1,
          baseDto({ targetType: 'investment', targetId: 1 }) as any,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('존재하지 않는 이동 대상이면 BadRequest (필수 반영)', async () => {
      await expect(
        svc().create(
          1,
          baseDto({ targetType: 'saving', targetId: 999 }) as any,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('transfer 타입이 아니면 target 무시', async () => {
      await svc().create(
        1,
        baseDto({
          type: 'expense',
          category: 'food',
          targetType: 'saving',
          targetId: 1,
        }) as any,
      );
      expect(savings[0].balance.toNumber()).toBe(10000);
    });
  });

  describe('update', () => {
    it('금액 변경 시 기존 효과 역반영 후 새 금액으로 재반영', async () => {
      const created = await svc().create(
        1,
        baseDto({ targetType: 'saving', targetId: 1 }) as any,
      );
      expect(savings[0].balance.toNumber()).toBe(15000);
      await svc().update(1, created.id, { amount: 8000 });
      expect(savings[0].balance.toNumber()).toBe(18000); // 10000 - 5000(역반영) + 8000
    });

    it('대상을 다른 곳으로 변경하면 이전 대상은 역반영, 새 대상에 반영', async () => {
      const created = await svc().create(
        1,
        baseDto({ targetType: 'saving', targetId: 1 }) as any,
      );
      await svc().update(1, created.id, {
        targetType: 'saving',
        targetId: 2,
      } as any);
      expect(savings[0].balance.toNumber()).toBe(10000);
      expect(savings[1].balance.toNumber()).toBe(15000);
    });

    it('옛 투자 계좌 자산이동(연결 id 없음)은 금액을 고쳐도 아무 잔액도 건드리지 않는다', async () => {
      txs.push({
        id: seq++,
        user_id: 1,
        deleted_at: null,
        type: 'transfer',
        date: new Date('2026-06-01'),
        title: 'ISA 예수금 적립',
        category: 'transfer',
        amount: dec(5000),
        pay_method: '',
        memo: null,
        recurring_schedule_id: null,
        subscription_id: null,
        target_type: 'investment',
        target_id: null,
      });
      await svc().update(1, txs[0].id, { amount: 8000 });
      expect(Number(String(txs[0].amount))).toBe(8000);
      expect(savings.map((x) => x.balance.toNumber())).toEqual([10000, 10000]);
    });

    // 예전에는 유형만 지출로 바꾸면 대상이 남아 지출 금액이 예적금 잔액에 계속 남았다
    it('자산이동을 지출로 바꾸면 대상 연동을 풀고 잔액을 되돌린다', async () => {
      const created = await svc().create(
        1,
        baseDto({ targetType: 'saving', targetId: 1 }) as any,
      );
      expect(savings[0].balance.toNumber()).toBe(15000);
      await svc().update(1, created.id, { type: 'expense' } as any);
      expect(savings[0].balance.toNumber()).toBe(10000);
      expect(txs[0].target_type).toBeNull();
      expect(txs[0].target_id).toBeNull();
    });

    // 화면이 비운 메모를 보내지 않아(또는 '' 로 남겨) 메모를 지울 수 없었다
    it('메모를 빈 문자열로 보내면 지운다(null)', async () => {
      const created = await svc().create(
        1,
        baseDto({ memo: '옛 메모' }) as any,
      );
      await svc().update(1, created.id, { memo: '' });
      expect(txs[0].memo).toBeNull();
    });

    it('수정 · 삭제는 트랜잭션 안에서 행을 잠그고 다시 읽는다', async () => {
      const created = await svc().create(
        1,
        baseDto({ targetType: 'saving', targetId: 1 }) as any,
      );
      prisma.$queryRaw.mockClear();
      await svc().update(1, created.id, { amount: 6000 });
      await svc().remove(1, created.id);
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
      expect(savings[0].balance.toNumber()).toBe(10000);
    });

    it('타인 소유 내역은 NotFound', async () => {
      const created = await svc().create(1, baseDto() as any);
      await expect(
        svc().update(2, created.id, { amount: 1 } as any),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('연동된 거래 삭제 시 대상 잔액 역반영', async () => {
      const created = await svc().create(
        1,
        baseDto({ targetType: 'saving', targetId: 1 }) as any,
      );
      await svc().remove(1, created.id);
      expect(savings[0].balance.toNumber()).toBe(10000);
      expect(txs[0].deleted_at).toBeInstanceOf(Date);
    });

    it('대상이 이미 삭제됐어도 거래 삭제는 허용(조용히 건너뜀)', async () => {
      const created = await svc().create(
        1,
        baseDto({ targetType: 'saving', targetId: 1 }) as any,
      );
      savings.length = 0;
      await expect(svc().remove(1, created.id)).resolves.toEqual({
        id: created.id,
      });
    });
  });

  describe('removeMany', () => {
    it('ids 비어있으면 BadRequest', async () => {
      await expect(svc().removeMany(1, [])).rejects.toThrow(
        BadRequestException,
      );
    });

    it('각 행의 대상별로 역반영 후 일괄 삭제', async () => {
      const a = await svc().create(
        1,
        baseDto({ targetType: 'saving', targetId: 1 }) as any,
      );
      const b = await svc().create(
        1,
        baseDto({ targetType: 'saving', targetId: 2 }) as any,
      );
      const res = await svc().removeMany(1, [a.id, b.id]);
      expect(res.count).toBe(2);
      expect(savings[0].balance.toNumber()).toBe(10000);
      expect(savings[1].balance.toNumber()).toBe(10000);
    });

    it('같은 대상 행은 금액을 합쳐 한 번만 역반영하고, 삭제 표시도 한 번에', async () => {
      const a = await svc().create(
        1,
        baseDto({ targetType: 'saving', targetId: 1, amount: 1000 }) as any,
      );
      const b = await svc().create(
        1,
        baseDto({ targetType: 'saving', targetId: 1, amount: 2000 }) as any,
      );
      const c = await svc().create(
        1,
        baseDto({ type: 'expense', category: 'food', amount: 3000 }) as any,
      );
      prisma.saving.updateMany.mockClear();

      const res = await svc().removeMany(1, [a.id, b.id, c.id]);

      expect(res.count).toBe(3);
      expect(prisma.saving.updateMany).toHaveBeenCalledTimes(1);
      expect(savings[0].balance.toNumber()).toBe(10000);
      expect(prisma.transaction.update).not.toHaveBeenCalled();
      expect(prisma.transaction.updateMany).toHaveBeenCalledTimes(1);
      expect(txs.every((t) => t.deleted_at)).toBe(true);
    });
  });

  describe('materializeRecurring', () => {
    const schedule = (id: number) => ({
      id,
      user_id: 1,
      deleted_at: null,
      kind: 'transaction',
      active: true,
      rule: { cycle: 'monthly', day: 15 },
      start_date: new Date('2026-01-15T00:00:00Z'),
      tx_type: 'expense',
      title: `설정${id}`,
      category: 'food',
      amount: dec(1000),
      pay_method: 'cash',
      memo: null,
      target_type: null,
      target_id: null,
    });

    it('이미 만든 회차는 설정마다가 아니라 한 번에 조회하고, 빠진 회차만 만든다', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-03-20T00:00:00Z'));
      prisma.recurringSchedule = {
        findMany: jest.fn(async () => [schedule(1), schedule(2)]),
        update: jest.fn(async () => ({})),
      };
      prisma.transaction.createMany = jest.fn(async () => ({ count: 0 }));
      // 설정 1 은 1월 회차를 이미 만들었다(삭제분 포함)
      prisma.transaction.findMany = jest.fn(async () => [
        { recurring_schedule_id: 1, date: new Date('2026-01-15T00:00:00Z') },
      ]);

      await svc().materializeRecurring(1);

      expect(prisma.transaction.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { user_id: 1, recurring_schedule_id: { in: [1, 2] } },
        }),
      );
      const created = prisma.transaction.createMany.mock.calls.map((c: any) =>
        c[0].data.map(
          (d: any) => `${d.recurring_schedule_id}:${d.recurring_period}`,
        ),
      );
      expect(created).toEqual([
        ['1:2026-02', '1:2026-03'],
        ['2:2026-01', '2:2026-02', '2:2026-03'],
      ]);
      jest.useRealTimers();
    });

    const run = async (
      schedules: any[],
      rows: any[] = [],
      now = '2026-03-20T00:00:00Z',
    ) => {
      jest.useFakeTimers().setSystemTime(new Date(now));
      prisma.recurringSchedule = {
        findMany: jest.fn(async () => schedules),
        update: jest.fn(async () => ({})),
      };
      prisma.transaction.createMany = jest.fn(async ({ data }: any) => ({
        count: data.length,
      }));
      prisma.transaction.findMany = jest.fn(async () => rows);
      try {
        return await svc().materializeRecurring(1);
      } finally {
        jest.useRealTimers();
      }
    };
    const createdOf = () =>
      prisma.transaction.createMany.mock.calls.flatMap((c: any) =>
        c[0].data.map((d: any) => d.recurring_period),
      );

    // 예전에는 지운 회차 행이 30일 뒤 영구 삭제되면 그 회차를 다시 만들었다
    it('처리 기준선(last_period) 이전 회차는 행이 없어도 다시 만들지 않는다', async () => {
      await run([{ ...schedule(1), last_period: '2026-02-15' }]);
      expect(createdOf()).toEqual(['2026-03']);
    });

    // 예전에는 회차 0 ~ 120 만 봐서 평일 자동이체가 약 6개월 뒤 멈췄다
    it('121회를 넘어도 계속 만든다 (평일 매일)', async () => {
      const res = await run(
        [
          {
            ...schedule(1),
            rule: { cycle: 'daily', day: 0 },
            start_date: new Date('2026-01-01T00:00:00Z'),
            last_period: '2026-11-30',
          },
        ],
        [],
        '2026-12-02T00:00:00Z',
      );
      expect(createdOf()).toEqual(['2026-12-01', '2026-12-02']);
      expect(res.created).toBe(2);
    });

    // 규칙 하나가 실패해도(연결 예적금 삭제) 다른 규칙은 만든다.
    // 예전에는 실패를 로그에만 남겨, 모든 규칙이 실패해도 예약 작업 기록은 성공이었다
    it('한 설정이 실패해도 다음 설정은 계속 만들고, 실패 수를 같이 돌려준다', async () => {
      const broken = {
        ...schedule(1),
        tx_type: 'transfer',
        target_type: 'saving',
        target_id: 999,
      };
      const res = await run([broken, schedule(2)], [], '2026-01-20T00:00:00Z');
      expect(res).toEqual({ created: 1, failed: 1 });
      expect(sysLog.error).toHaveBeenCalled();
    });

    // 지출 규칙에 대상이 남아 있어도 예적금 잔액은 건드리지 않는다
    it('자산이동이 아닌 규칙은 대상 잔액에 반영하지 않는다', async () => {
      await run(
        [{ ...schedule(1), target_type: 'saving', target_id: 1 }],
        [],
        '2026-01-20T00:00:00Z',
      );
      expect(savings[0].balance.toNumber()).toBe(10000);
    });

    // 예전에는 대상을 거래에 그대로 적어, 그 거래를 고치거나 지우면 더한 적 없는 금액을 예적금에서 뺐다
    it('자산이동이 아닌 규칙의 회차에는 대상을 적지 않는다', async () => {
      await run(
        [{ ...schedule(1), target_type: 'saving', target_id: 1 }],
        [],
        '2026-01-20T00:00:00Z',
      );
      const row = prisma.transaction.createMany.mock.calls[0][0].data[0];
      expect([row.target_type, row.target_id]).toEqual([null, null]);
    });

    // 예전에는 새 형식 기준선이 있어도 거래일을 같이 봐서, 자동 생성 거래를 뒤 날짜로 옮기면 그 사이 회차를 건너뛰었다
    it('새 형식 기준선이 있으면 옮긴 거래일은 보지 않는다', async () => {
      await run(
        [{ ...schedule(1), last_period: '2026-02-15' }],
        // 2월 회차를 3월 18일로 옮겼다
        [{ recurring_schedule_id: 1, date: new Date('2026-03-18T00:00:00Z') }],
      );
      expect(createdOf()).toEqual(['2026-03']);
    });
  });
  describe('categoryTop', () => {
    afterEach(() => jest.useRealTimers());

    it('month 가 없으면 KST 기준 지난달 지출만 집계한다', async () => {
      // UTC 2026-12-31 15:30 = KST 2027-01-01 00:30 — 지난달은 2026-12
      jest.useFakeTimers().setSystemTime(new Date('2026-12-31T15:30:00Z'));
      prisma.transaction.groupBy = jest.fn(async () => [
        { category: 'food_dining', _sum: { amount: dec(12000) } },
      ]);
      prisma.$queryRaw.mockResolvedValueOnce([
        { m: '2026-12' },
        { m: '2026-03' },
      ]);
      prisma.category.findMany.mockResolvedValueOnce([
        { code: 'food', label: '식비', parent_code: null },
        { code: 'food_dining', label: '외식', parent_code: 'food' },
      ]);
      const res = await svc().categoryTop(1);
      expect(prisma.transaction.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            user_id: 1,
            deleted_at: null,
            type: 'expense',
            date: {
              gte: new Date('2026-12-01T00:00:00Z'),
              lt: new Date('2027-01-01T00:00:00Z'),
            },
          },
        }),
      );
      // 달 목록은 이 사용자의 이번 달(KST 2027-01) 앞까지만 — 태그드 템플릿이라 값은 둘째 인자부터
      expect(prisma.$queryRaw.mock.lastCall.slice(1)).toEqual([
        1,
        '2027-01-01',
      ]);
      expect(res).toEqual({
        month: '2026-12',
        months: ['2026-12', '2026-03'],
        total: 12000,
        items: [{ code: 'food', label: '식비', amount: 12000, ratio: 1 }],
      });
    });

    it('지출이 하나도 없으면 months 는 빈 배열', async () => {
      prisma.transaction.groupBy = jest.fn(async () => []);
      const res = await svc().categoryTop(1, '2026-11');
      expect(res).toEqual({
        month: '2026-11',
        months: [],
        total: 0,
        items: [],
      });
    });

    it('month 형식이 틀리면 400', async () => {
      await expect(svc().categoryTop(1, '2026-13')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });
});
