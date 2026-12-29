import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { env } from '../config/env';
import { SecurityService } from './security.service';

// env 는 얼어 있어 바꿀 수 없다 — 데모 분기를 시험하려고 바꿀 수 있는 사본으로 바꿔 끼운다
jest.mock('../config/env', () => ({
  env: { ...jest.requireActual('../config/env').env },
}));

// 「이 기기」 는 요청한 access 토큰의 세션 id(sid)로 가린다 — is_current 는 마지막 로그인 기기라 다른 기기가 로그인하면 넘어간다
describe('SecurityService — 요청 기기 기준', () => {
  let prisma: any;
  const accessLog = { log: jest.fn() };
  const svc = () => new SecurityService(prisma, accessLog as any);

  // 요청 기기는 5, 그 뒤 다른 기기(6)가 로그인해 is_current 가 6 으로 넘어간 상태
  const rows = [
    {
      id: 6,
      device: '새 기기',
      device_type: 'desktop',
      location: '2.2.2.2',
      is_current: true,
      status: 'active',
      last_active_at: new Date('2026-12-04T10:00:00Z'),
    },
    {
      id: 5,
      device: '내 기기',
      device_type: 'desktop',
      location: '1.1.1.1',
      is_current: false,
      status: 'active',
      last_active_at: new Date('2026-12-04T09:00:00Z'),
    },
  ];

  beforeEach(() => {
    prisma = {
      loginSession: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      refreshToken: { updateMany: jest.fn() },
      pushSubscription: { deleteMany: jest.fn() },
      $transaction: jest.fn((ops: any[]) => Promise.all(ops)),
    };
  });

  it('목록의 isCurrent 는 요청 기기에만 붙고 맨 앞에 온다', async () => {
    prisma.loginSession.findMany.mockResolvedValue(rows);
    const list = await svc().sessions(1, 5);
    expect(list.map((s) => [s.id, s.isCurrent])).toEqual([
      [5, true],
      [6, false],
    ]);
  });

  it('요청 기기 자신은 단건 차단할 수 없다', async () => {
    prisma.loginSession.findFirst.mockResolvedValue(rows[1]);
    await expect(svc().revokeSession(1, 5, 5)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('마지막 로그인 기기라도 요청 기기가 아니면 단건 차단된다', async () => {
    prisma.loginSession.findFirst.mockResolvedValue(rows[0]);
    await expect(svc().revokeSession(1, 6, 5)).resolves.toEqual({ id: 6 });
  });

  it('전체 차단은 요청 기기만 남긴다', async () => {
    prisma.loginSession.findMany.mockResolvedValue([{ id: 6 }]);
    await svc().revokeAll(1, 5);
    expect(prisma.loginSession.findMany).toHaveBeenCalledWith({
      where: { user_id: 1, revoked_at: null, id: { not: 5 } },
      select: { id: true },
    });
  });

  // 데모는 방문자 모두가 한 계정을 같이 써, 세션을 끊으면 다른 방문자가 쫓겨난다
  describe('데모', () => {
    afterEach(() => ((env as { DEMO_MODE: boolean }).DEMO_MODE = false));

    it('단건 로그아웃을 막는다', async () => {
      (env as { DEMO_MODE: boolean }).DEMO_MODE = true;
      prisma.loginSession.findFirst.mockResolvedValue(rows[0]);
      await expect(svc().revokeSession(1, 6, 5)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.loginSession.update).not.toHaveBeenCalled();
    });

    it('전체 로그아웃을 막는다', async () => {
      (env as { DEMO_MODE: boolean }).DEMO_MODE = true;
      await expect(svc().revokeAll(1, 5)).rejects.toThrow(ForbiddenException);
      expect(prisma.loginSession.updateMany).not.toHaveBeenCalled();
    });
  });

  // 배포 직후 sid 없는 옛 access 토큰(15분) — 예전처럼 is_current 로 가린다
  it('sid 가 없으면 is_current 기기를 남긴다', async () => {
    prisma.loginSession.findMany.mockResolvedValue([]);
    await svc().revokeAll(1, undefined);
    expect(prisma.loginSession.findMany).toHaveBeenCalledWith({
      where: { user_id: 1, revoked_at: null, is_current: false },
      select: { id: true },
    });
  });
});
