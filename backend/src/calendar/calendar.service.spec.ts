import { CalendarService } from './calendar.service';
import { HolidayService } from '../holiday/holiday.service';

// 캘린더 — 일괄 추가(한 트랜잭션) · 알림 대상(오늘 회차가 있는 일정만)
describe('CalendarService', () => {
  let prisma: any;
  const svc = () => new CalendarService(prisma, {} as HolidayService);
  const d = (s: string) => new Date(`${s}T00:00:00Z`);

  function row(over: Record<string, any> = {}) {
    return {
      id: 1,
      user_id: 1,
      date: d('2026-10-27'),
      type: 'task',
      title: '연말정산 서류',
      memo: null,
      is_lunar: false,
      lunar_month: null,
      lunar_day: null,
      lunar_leap: false,
      recur_freq: 'none',
      recur_until: null,
      notify: true,
      period_start: null,
      done: false,
      source: null,
      external_id: null,
      deleted_at: null,
      created_at: new Date(),
      updated_at: new Date(),
      ...over,
    };
  }

  beforeEach(() => {
    let nextId = 1;
    prisma = {
      calendarEvent: {
        create: jest.fn(async ({ data }: any) =>
          row({ ...data, id: nextId++ }),
        ),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      $transaction: jest.fn(async (ops: Promise<unknown>[]) =>
        Promise.all(ops),
      ),
    };
  });

  describe('bulkCreate', () => {
    it('여러 건을 한 트랜잭션으로 저장하고, 알림을 안 보냈으면 꺼진 채로 저장한다', async () => {
      const res = await svc().bulkCreate(1, [
        {
          date: '2026-11-03',
          type: 'task',
          title: '연말정산 서류',
          notify: true,
        },
        { date: '2026-11-20', type: 'exp', title: '여권 만료' },
      ]);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(
        prisma.calendarEvent.create.mock.calls.map(([a]: any) => a.data),
      ).toEqual([
        expect.objectContaining({
          user_id: 1,
          date: d('2026-11-03'),
          type: 'task',
          title: '연말정산 서류',
          notify: true,
          recur_freq: 'none',
        }),
        expect.objectContaining({
          user_id: 1,
          date: d('2026-11-20'),
          type: 'exp',
          title: '여권 만료',
          notify: false,
        }),
      ]);
      expect(res.map((e) => [e.date, e.title, e.notify])).toEqual([
        ['2026-11-03', '연말정산 서류', true],
        ['2026-11-20', '여권 만료', false],
      ]);
    });
  });

  // 일시정지 구독은 결제가 없는데 캘린더에 결제 일정으로 나왔다
  it('구독 결제 일정에서 일시정지 구독은 뺀다', async () => {
    prisma.subscription = { findMany: jest.fn(async () => []) };
    prisma.saving = { findMany: jest.fn(async () => []) };

    await (svc() as any).virtualEvents(1);

    expect(prisma.subscription.findMany.mock.calls[0][0].where).toMatchObject({
      status: { not: 'paused' },
    });
  });

  // 대시보드는 원본 날짜가 오늘 이후인 일정만 봐서, 지난달 시작한 매주 일정의 이번 주 회차가 빠졌다
  it('내 일정 다가오는 회차 — 반복 일정은 다음 회차로, 가까운 순 limit 건', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-27T03:00:00Z')); // KST 10-27
    prisma.calendarEvent.findMany.mockResolvedValue([
      row({ id: 1, title: '다음 달 한 번', date: d('2026-11-20') }),
      row({
        id: 2,
        title: '지난달부터 매주',
        date: d('2026-09-29'),
        recur_freq: 'weekly',
      }),
      row({ id: 3, title: '모레 한 번', date: d('2026-10-29') }),
    ]);

    const res = await svc().upcomingOwnEvents(1, 2);

    expect(res).toEqual([
      { type: 'task', title: '지난달부터 매주', date: '2026-10-27' },
      { type: 'task', title: '모레 한 번', date: '2026-10-29' },
    ]);
    jest.useRealTimers();
  });

  describe('받아 온 일정', () => {
    it('고치거나 지울 수 없고, 화면에 external 로 알린다', async () => {
      prisma.calendarEvent.findFirst.mockResolvedValue(
        row({ source: 'external', external_id: 'a-1' }),
      );
      await expect(svc().update(1, 1, { title: '바꿈' })).rejects.toThrow(
        '다른 앱에서 받아 온 일정',
      );
      await expect(svc().remove(1, 1)).rejects.toThrow(
        '다른 앱에서 받아 온 일정',
      );
      expect(prisma.calendarEvent.update).not.toHaveBeenCalled();

      prisma.calendarEvent.findMany.mockResolvedValue([
        row({ source: 'external', external_id: 'a-1' }),
        row({ id: 2 }),
      ]);
      const list = await svc().upcomingOwnEvents(1, 5);
      expect(list).toHaveLength(2);
    });

    it('직접 넣은 일정은 그대로 고친다', async () => {
      prisma.calendarEvent.findFirst.mockResolvedValue(row());
      prisma.calendarEvent.update.mockResolvedValue(row({ title: '바꿈' }));
      const dto = await svc().update(1, 1, { title: '바꿈' });
      expect(dto.external).toBe(false);
    });
  });

  describe('notifyTargetsOn', () => {
    it('알림을 켠 일정만, 반복 일정은 그날 회차가 있을 때만 돌려준다', async () => {
      prisma.calendarEvent.findMany.mockResolvedValue([
        row({ id: 1, title: '오늘 한 번' }),
        row({
          id: 2,
          title: '3주 전부터 매주',
          date: d('2026-10-06'),
          recur_freq: 'weekly',
        }),
        row({
          id: 3,
          title: '내일이 회차',
          date: d('2026-10-07'),
          recur_freq: 'weekly',
        }),
        row({
          id: 4,
          title: '매월 27일',
          date: d('2026-01-27'),
          recur_freq: 'monthly',
        }),
      ]);

      const res = await svc().notifyTargetsOn(1, d('2026-10-27'));

      expect(res.map((e) => e.title)).toEqual([
        '오늘 한 번',
        '3주 전부터 매주',
        '매월 27일',
      ]);
      const where = prisma.calendarEvent.findMany.mock.calls[0][0].where;
      expect(where).toBeDefined();
    });

    // 예전에는 첫 회차부터 1,000번만 세어, 2000년에 시작한 매주 일정(약 1,400주)이 오늘 회차를 놓쳤다
    it('오래전에 시작한 반복 일정도 오늘 회차를 찾는다', async () => {
      prisma.calendarEvent.findMany.mockResolvedValue([
        row({
          id: 5,
          title: '2000년부터 매주 화요일',
          date: d('2000-01-04'),
          recur_freq: 'weekly',
        }),
        row({
          id: 6,
          title: '1990년부터 매월 27일',
          date: d('1990-01-27'),
          recur_freq: 'monthly',
        }),
      ]);

      const res = await svc().notifyTargetsOn(1, d('2026-10-27'));

      expect(res.map((e) => e.title)).toEqual([
        '2000년부터 매주 화요일',
        '1990년부터 매월 27일',
      ]);
    });

    it('알림 대상 조회 조건 — 완료한 일정은 알리지 않는다', async () => {
      prisma.calendarEvent.findMany.mockResolvedValue([]);
      await svc().notifyTargetsOn(1, d('2026-10-27'));
      const where = prisma.calendarEvent.findMany.mock.calls[0][0].where;
      expect(where).toMatchObject({
        user_id: 1,
        deleted_at: null,
        notify: true,
        done: false,
      });
    });
  });

  describe('완료 · 기간', () => {
    it('다가오는 일정에서 완료한 일정은 뺀다', async () => {
      prisma.calendarEvent.findMany.mockResolvedValue([]);
      await svc().upcomingOwnEvents(1, 5);
      expect(
        prisma.calendarEvent.findMany.mock.calls[0][0].where,
      ).toMatchObject({ done: false });
    });

    it('응답에 기간 시작일 · 완료 여부를 싣는다', async () => {
      prisma.calendarEvent.findFirst.mockResolvedValue(row());
      prisma.calendarEvent.update.mockResolvedValue(
        row({ period_start: d('2026-10-24'), done: true }),
      );
      const dto = await svc().update(1, 1, { title: '바꿈' });
      expect(dto.periodStart).toBe('2026-10-24');
      expect(dto.done).toBe(true);
    });

    // 마감이 다음 달인 기간 일정은 date 만 보면 이번 달 조회에서 빠진다
    it('달 조회는 기간이 그 달에 걸치는 일정도 가져온다', async () => {
      prisma.calendarEvent.findMany.mockResolvedValue([]);
      prisma.subscription = { findMany: jest.fn(async () => []) };
      prisma.saving = { findMany: jest.fn(async () => []) };
      prisma.userSettings = {
        findUnique: jest.fn(async () => ({ show_holidays: false })),
      };
      await svc().findAll(1, '2026-10');
      const { OR } = prisma.calendarEvent.findMany.mock.calls[0][0].where;
      expect(OR[0]).toEqual({
        recur_freq: 'none',
        date: { gte: d('2026-10-01') },
        OR: [
          { period_start: null, date: { lt: d('2026-11-01') } },
          { period_start: { lt: d('2026-11-01') } },
        ],
      });
    });

    it('기간은 시작일이 마감일보다 앞이고, 반복 · 음력이 아닐 때만', async () => {
      await expect(
        svc().create(1, {
          date: '2026-11-03',
          periodStart: '2026-11-03',
          type: 'task',
          title: 'x',
        }),
      ).rejects.toThrow('시작일');
      await expect(
        svc().create(1, {
          date: '2026-11-03',
          periodStart: '2026-11-01',
          recurFreq: 'weekly',
          type: 'task',
          title: 'x',
        }),
      ).rejects.toThrow('반복');
      // 고칠 때는 저장된 값과 합쳐서 본다 — 기간 일정을 매주 반복으로 바꾸면 막는다
      prisma.calendarEvent.findFirst.mockResolvedValue(
        row({ period_start: d('2026-10-24') }),
      );
      await expect(svc().update(1, 1, { recurFreq: 'weekly' })).rejects.toThrow(
        '반복',
      );
      expect(prisma.calendarEvent.update).not.toHaveBeenCalled();

      const ok = await svc().create(1, {
        date: '2026-11-03',
        periodStart: '2026-11-01',
        type: 'task',
        title: 'x',
      });
      expect(prisma.calendarEvent.create.mock.calls[0][0].data).toMatchObject({
        period_start: d('2026-11-01'),
      });
      expect(ok.periodStart).toBe('2026-11-01');
    });

    it('고칠 때 periodStart 를 null 로 보내면 기간을 지운다', async () => {
      prisma.calendarEvent.findFirst.mockResolvedValue(
        row({ period_start: d('2026-10-24') }),
      );
      prisma.calendarEvent.update.mockResolvedValue(row());
      await svc().update(1, 1, { periodStart: null, recurFreq: 'weekly' });
      expect(prisma.calendarEvent.update.mock.calls[0][0].data).toMatchObject({
        period_start: null,
      });
    });
  });
});
