import { SavingService } from './saving.service';

// 예적금 삭제 — 연결된 자동이체 규칙을 멈춰, 없는 예적금으로 회차를 만들다 실패하지 않게 한다
describe('SavingService 삭제', () => {
  let prisma: any;
  const svc = () => new SavingService(prisma);

  beforeEach(() => {
    prisma = {
      saving: {
        findFirst: jest.fn(async () => ({ id: 7, user_id: 1 })),
        update: jest.fn(async () => ({})),
        updateMany: jest.fn(async () => ({ count: 2 })),
      },
      recurringSchedule: { updateMany: jest.fn(async () => ({ count: 1 })) },
      $transaction: jest.fn(async (ops: Promise<unknown>[]) =>
        Promise.all(ops),
      ),
    };
  });

  it('하나를 지우면 그 예적금으로 옮기는 자동이체 규칙을 멈춘다', async () => {
    await svc().remove(1, 7);
    expect(prisma.recurringSchedule.updateMany).toHaveBeenCalledWith({
      where: {
        user_id: 1,
        target_type: 'saving',
        target_id: { in: [7] },
        active: true,
      },
      data: { active: false },
    });
  });

  // 예전에는 null 을 「보내지 않음」 과 똑같이 봐서 만기일을 비울 수 없었다
  it('수정에서 만기일을 null 로 보내면 지운다', async () => {
    prisma.saving.update = jest.fn(async ({ data }: any) => ({
      id: 7,
      bank: 'b',
      name: 'n',
      type: 'deposit',
      interest_rate: { toNumber: () => 3 },
      monthly_amount: { toNumber: () => 0 },
      start_date: new Date('2026-01-01'),
      maturity_date: data.maturity_date ?? null,
      balance: { toNumber: () => 0 },
      memo: null,
    }));
    await svc().update(1, 7, { maturityDate: null });
    expect(prisma.saving.update.mock.calls[0][0].data.maturity_date).toBeNull();
  });

  // 화면은 비운 메모를 '' 로 보낸다 — 다른 기능(가계부 · 구독)처럼 null 로 저장한다
  it('수정에서 메모를 비우면 지우고, 보내지 않으면 그대로 둔다', async () => {
    prisma.saving.update = jest.fn(async () => ({
      id: 7,
      bank: 'b',
      name: 'n',
      type: 'deposit',
      interest_rate: { toNumber: () => 3 },
      monthly_amount: { toNumber: () => 0 },
      start_date: new Date('2026-01-01'),
      maturity_date: null,
      balance: { toNumber: () => 0 },
      memo: null,
    }));
    await svc().update(1, 7, { memo: '' });
    await svc().update(1, 7, { name: 'n' });
    const sent = prisma.saving.update.mock.calls.map((c: any) => c[0].data);
    expect(sent[0].memo).toBeNull();
    expect(sent[1].memo).toBeUndefined();
  });

  it('여러 개를 지워도 연결된 규칙을 모두 멈춘다', async () => {
    await svc().removeMany(1, [7, 8]);
    expect(prisma.recurringSchedule.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          user_id: 1,
          target_id: { in: [7, 8] },
        }),
      }),
    );
  });
});
