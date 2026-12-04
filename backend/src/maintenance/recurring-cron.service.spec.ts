import { RecurringCronService } from './recurring-cron.service';

// 반복거래 예약 작업 — 설정 하나라도 실패하면 나머지를 다 처리한 뒤 실행을 실패로 남긴다
describe('RecurringCronService', () => {
  const make = (result: { created: number; failed: number }) => {
    const prisma = {
      user: { findMany: jest.fn(async () => [{ id: 1 }, { id: 2 }]) },
    };
    const tx = { materializeRecurring: jest.fn(async () => result) };
    const sysLog = { info: jest.fn(), error: jest.fn() };
    return {
      svc: new RecurringCronService(prisma as any, tx as any, sysLog as any),
      tx,
    };
  };

  it('모두 성공하면 만든 건수를 요약한다', async () => {
    const { svc } = make({ created: 2, failed: 0 });
    await expect(svc.run()).resolves.toBe('반복거래 4건 (사용자 2명)');
  });

  // 예전에는 설정별 실패를 로그에만 남겨, 연결 예적금이 지워진 규칙이 매일 실패해도 실행 기록은 성공이었다
  it('설정이 실패한 사용자가 있으면 모두 처리한 뒤 실패로 마감한다', async () => {
    const { svc, tx } = make({ created: 1, failed: 1 });
    await expect(svc.run()).rejects.toThrow('실패 2명');
    expect(tx.materializeRecurring).toHaveBeenCalledTimes(2);
  });
});
