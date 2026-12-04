import { Prisma } from '@prisma/client';
import { SettingsService } from './settings.service';

// 설정 행 — 처음 여는 요청 두 개가 겹쳐도 한쪽이 유니크 충돌로 실패하지 않는다
describe('SettingsService.getOrCreate', () => {
  it('동시에 만든 행이 먼저 들어갔으면(P2002) 그 행을 다시 읽어 돌려준다', async () => {
    const row = { user_id: 1 };
    const prisma: any = {
      userSettings: {
        findUnique: jest.fn().mockResolvedValueOnce(null),
        findUniqueOrThrow: jest.fn(async () => row),
        create: jest.fn(async () => {
          throw new Prisma.PrismaClientKnownRequestError('dup', {
            code: 'P2002',
            clientVersion: 'test',
          });
        }),
      },
    };
    await expect(
      (new SettingsService(prisma) as any).getOrCreate(1),
    ).resolves.toBe(row);
  });
});
