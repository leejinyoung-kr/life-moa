import { BadRequestException, NotFoundException } from '@nestjs/common';
import { RecurringScheduleService } from './recurring-schedule.service';

// 자동이체 설정 — 반복 규칙 검증, 목록/토글/삭제 회귀 테스트.
describe('RecurringScheduleService', () => {
  let schedules: any[];
  let seq: number;
  let prisma: any;

  const svc = () => new RecurringScheduleService(prisma);

  beforeEach(() => {
    schedules = [];
    seq = 1;

    prisma = {
      recurringSchedule: {
        findMany: jest.fn(async ({ where }: any) =>
          schedules.filter(
            (s) =>
              s.user_id === where.user_id &&
              s.deleted_at == null &&
              (where.kind === undefined || s.kind === where.kind),
          ),
        ),
        findFirst: jest.fn(
          async ({ where }: any) =>
            schedules.find(
              (s) =>
                s.id === where.id &&
                s.user_id === where.user_id &&
                s.deleted_at == null,
            ) ?? null,
        ),
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: seq++,
            deleted_at: null,
            last_period: null,
            created_at: new Date(),
            updated_at: new Date(),
            ...data,
          };
          schedules.push(row);
          return row;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const row = schedules.find((s) => s.id === where.id);
          Object.assign(
            row,
            Object.fromEntries(
              Object.entries(data).filter(([, v]) => v !== undefined),
            ),
          );
          return row;
        }),
      },
    };
  });

  describe('create', () => {
    it('반복 규칙(cycle) 없으면 BadRequest', async () => {
      await expect(
        svc().create(1, {
          kind: 'transaction',
          rule: {},
          startDate: '2026-01-01',
          txType: 'expense',
          title: 'A',
          category: 'c',
          amount: 1000,
        } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('kind=transaction 정상 입력이면 생성', async () => {
      const res = await svc().create(1, {
        kind: 'transaction',
        rule: { cycle: 'monthly', day: 25 },
        startDate: '2026-01-25',
        txType: 'income',
        title: '월급',
        category: 'income_salary',
        amount: 3000000,
      } as any);
      expect(res.title).toBe('월급');
      expect(res.amount).toBe(3000000);
    });
  });

  describe('update/toggle/remove', () => {
    async function seedTx() {
      return svc().create(1, {
        kind: 'transaction',
        rule: { cycle: 'monthly', day: 25 },
        startDate: '2026-01-25',
        txType: 'expense',
        title: '월세',
        category: 'housing_rent',
        amount: 500000,
      } as any);
    }

    it('타인 소유 스케줄은 NotFound', async () => {
      const created = await seedTx();
      schedules[0].user_id = 2;
      await expect(
        svc().update(1, created.id, { title: 'X' } as any),
      ).rejects.toThrow(NotFoundException);
    });

    it('toggle 하면 active가 반전됨', async () => {
      const created = await seedTx();
      expect(created.active).toBe(true);
      const toggled = await svc().toggle(1, created.id);
      expect(toggled.active).toBe(false);
    });

    it('삭제하면 deleted_at이 채워지고 목록에서 사라짐', async () => {
      const created = await seedTx();
      await svc().remove(1, created.id);
      const list = await svc().findAll(1, {});
      expect(list).toHaveLength(0);
    });

    // 예전에는 월간 → 주간으로 바꾸면 옛 시작일부터 주간 회차를 과거까지 새로 만들었다
    it('규칙을 바꾸면 기준선을 어제로 당겨 과거 회차를 만들지 않는다', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-04T03:00:00Z'));
      try {
        const created = await seedTx();
        await svc().update(1, created.id, {
          rule: { cycle: 'weekly', day: 1 },
        });
        expect(schedules[0].last_period).toBe('2026-12-03');
      } finally {
        jest.useRealTimers();
      }
    });

    // 예전에는 옛 형식(월) 기준선을 그 달 말일로 읽어 새 규칙의 기준선으로 저장해, 바꾼 날부터 월말까지 회차가 빠졌다
    it('옛 형식(월) 기준선이면 규칙을 바꿀 때 어제로 둔다', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-04T03:00:00Z'));
      try {
        const created = await seedTx();
        schedules[0].last_period = '2026-12';
        await svc().update(1, created.id, {
          rule: { cycle: 'daily', day: 0 },
        });
        expect(schedules[0].last_period).toBe('2026-12-03');
      } finally {
        jest.useRealTimers();
      }
    });

    // 예전에는 연결 필드를 빼면 그대로 둬서, 연결을 풀거나 지출로 바꿔도 다음 회차가 예적금에 계속 더해졌다
    it('대상을 null 로 보내면 예적금 연동을 푼다', async () => {
      const created = await seedTx();
      Object.assign(schedules[0], {
        tx_type: 'transfer',
        target_type: 'saving',
        target_id: 3,
      });
      await svc().update(1, created.id, {
        targetType: null,
        targetId: null,
      });
      expect(schedules[0]).toMatchObject({
        target_type: null,
        target_id: null,
      });
    });

    it('자산이동이 아닌 유형으로 바꾸면 연동을 푼다', async () => {
      const created = await seedTx();
      Object.assign(schedules[0], {
        tx_type: 'transfer',
        target_type: 'saving',
        target_id: 3,
      });
      await svc().update(1, created.id, { txType: 'expense' } as any);
      expect(schedules[0]).toMatchObject({
        target_type: null,
        target_id: null,
      });
    });

    it('이름 · 금액만 바꾸면 기준선은 그대로', async () => {
      const created = await seedTx();
      await svc().update(1, created.id, { title: '관리비' });
      expect(schedules[0].last_period).toBeNull();
    });
  });

  describe('규칙 검증', () => {
    const make = (rule: Record<string, unknown>) =>
      svc().create(1, {
        kind: 'transaction',
        rule,
        startDate: '2026-01-01',
        txType: 'expense',
        title: 'A',
        category: 'c',
        amount: 1000,
      } as any);

    // 예전에는 day 없는 주간 규칙이 저장된 뒤 다음 실행일 계산에서 목록 전체가 실패했다
    it.each([
      { cycle: 'weekly' },
      { cycle: 'weekly', day: 7 },
      { cycle: 'monthly', day: 0 },
      { cycle: 'monthly', day: 32 },
      { cycle: 'yearly', day: 1, month: 13 },
      { cycle: 'hourly', day: 1 },
      { cycle: 'monthly', day: 1, weekendAdjust: 'sideways' },
    ])('잘못된 규칙 %p 는 저장 전에 400', async (rule) => {
      await expect(make(rule)).rejects.toThrow(BadRequestException);
      expect(schedules).toHaveLength(0);
    });

    it('평일 매일(daily)은 day 없이도 된다', async () => {
      await expect(make({ cycle: 'daily' })).resolves.toBeTruthy();
    });
  });

  describe('다음 실행일', () => {
    it('기준선(실행일) 다음 회차를 보여 준다', async () => {
      await svc().create(1, {
        kind: 'transaction',
        rule: { cycle: 'monthly', day: 25 },
        startDate: '2026-01-25',
        txType: 'expense',
        title: '월세',
        category: 'c',
        amount: 1,
      } as any);
      schedules[0].last_period = '2026-11-25';
      const [row] = await svc().findAll(1, {});
      expect(row.nextRunDate).toBe('2026-12-25');
    });
  });
});
