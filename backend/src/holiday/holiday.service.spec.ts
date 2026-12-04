import { HolidayService } from './holiday.service';
import { HolidayCronService } from '../maintenance/holiday-cron.service';

const mockEnv: { HOLIDAY_API_KEY?: string } = { HOLIDAY_API_KEY: 'k' };
jest.mock('../config/env', () => ({
  get env() {
    return mockEnv;
  },
}));

// 공휴일 — 캘린더 조회는 실패해도 빈 목록, 사전 캐싱(크론)은 실패를 실패로 남기고 캐시된 연도도 새로 받는다
describe('HolidayService', () => {
  let prisma: any;
  let fetchMock: jest.Mock;
  const ok = (items: unknown) => ({
    ok: true,
    status: 200,
    json: async () => ({ response: { body: { items: { item: items } } } }),
  });

  beforeEach(() => {
    mockEnv.HOLIDAY_API_KEY = 'k';
    prisma = {
      holiday: {
        findMany: jest.fn(async () => []),
        createMany: jest.fn(async () => ({ count: 0 })),
        deleteMany: jest.fn(async () => ({ count: 0 })),
      },
      $transaction: jest.fn(async (ops: Promise<unknown>[]) =>
        Promise.all(ops),
      ),
    };
    fetchMock = jest.fn();
    global.fetch = fetchMock;
  });

  it('캘린더 조회는 API 가 실패해도 빈 목록으로 넘어간다', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500 });
    await expect(new HolidayService(prisma).getForYear(2027)).resolves.toEqual(
      [],
    );
  });

  // 예전에는 API 오류도 빈 목록이라 사전 캐싱이 「0건」 성공으로 남았다
  it('사전 캐싱은 API 오류를 실패로 던진다', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500 });
    const cron = new HolidayCronService(new HolidayService(prisma));
    await expect(cron.prefetch()).rejects.toThrow('500');
  });

  // 예전에는 한 건이라도 캐시돼 있으면 다시 받지 않아, 임시공휴일 지정이 반영되지 않았다
  it('사전 캐싱은 캐시된 연도도 새로 받아 바꾼다', async () => {
    prisma.holiday.findMany.mockResolvedValue([
      { date: new Date('2027-01-01'), name: '1월1일', is_substitute: false },
    ]);
    fetchMock.mockResolvedValue(
      ok([
        { locdate: 20270101, dateName: '1월1일', isHoliday: 'Y' },
        { locdate: 20270603, dateName: '임시공휴일', isHoliday: 'Y' },
      ]),
    );
    await new HolidayService(prisma).refreshYear(2027);

    expect(prisma.holiday.deleteMany).toHaveBeenCalledWith({
      where: { year: 2027 },
    });
    expect(prisma.holiday.createMany.mock.calls[0][0].data).toHaveLength(2);
  });

  // 예전에는 HTTP 200 + 본문 결과 코드 오류(키 미등록 · 호출 한도)를 빈 목록으로 보고 성공으로 남겼다
  it('사전 캐싱은 본문 결과 코드 오류도 실패로 던진다', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        response: {
          header: {
            resultCode: '22',
            resultMsg: 'LIMITED NUMBER OF SERVICE REQUESTS EXCEEDS ERROR.',
          },
        },
      }),
    });
    const cron = new HolidayCronService(new HolidayService(prisma));
    await expect(cron.prefetch()).rejects.toThrow('22');
  });

  it('새로 받은 목록이 비었으면 기존 캐시를 지우지 않는다', async () => {
    fetchMock.mockResolvedValue(ok(undefined));
    expect(await new HolidayService(prisma).refreshYear(2028)).toBe(0);
    expect(prisma.holiday.deleteMany).not.toHaveBeenCalled();
  });

  it('API 키가 없으면 사전 캐싱은 건너뛴다(실패 아님)', async () => {
    mockEnv.HOLIDAY_API_KEY = undefined;
    const cron = new HolidayCronService(new HolidayService(prisma));
    await expect(cron.prefetch()).resolves.toMatch('건너뜀');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
