import {
  EXTERNAL_SOURCE,
  ExternalCalendarService,
  parseFeed,
} from './external-calendar.service';
import { PrismaService } from '../prisma/prisma.service';

// 외부 일정 받아 오기 — 응답 확인 · 만들기 · 고치기 · 되살리기 · 지우기, 실패면 아무것도 안 바꿈. fetch · Prisma 는 가짜
describe('ExternalCalendarService', () => {
  let rows: Record<string, unknown>[];
  let create: jest.Mock;
  let update: jest.Mock;
  let updateMany: jest.Mock;
  let transaction: jest.Mock;
  let findUser: jest.Mock;
  let fetchMock: jest.SpyInstance;

  const svc = () =>
    new ExternalCalendarService({
      user: { findUnique: findUser },
      calendarEvent: {
        findMany: jest.fn(async () => rows),
        create,
        update,
        updateMany,
      },
      $transaction: transaction,
    } as unknown as PrismaService);
  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status });
  // 이미 받아 온 일정 행
  const row = (
    id: number,
    ext: string,
    extra: Record<string, unknown> = {},
  ) => ({
    id,
    user_id: 7,
    source: EXTERNAL_SOURCE,
    external_id: ext,
    date: new Date('2027-01-05T00:00:00Z'),
    title: '서류 내기',
    memo: null,
    done: false,
    deleted_at: null,
    ...extra,
  });

  beforeEach(() => {
    rows = [];
    create = jest.fn((a: unknown) => ({ op: 'create', a }));
    update = jest.fn((a: unknown) => ({ op: 'update', a }));
    updateMany = jest.fn((a: unknown) => ({ op: 'updateMany', a }));
    transaction = jest.fn(async () => []);
    findUser = jest.fn(async () => ({ id: 7 }));
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => fetchMock.mockRestore());

  it('토큰으로 부르고, 없는 것은 알림을 켠 할 일로 만든다', async () => {
    fetchMock.mockResolvedValue(
      reply(200, {
        items: [
          { id: 'a-1', date: '2027-01-05', title: '서류 내기', memo: '메모' },
        ],
      }),
    );
    expect(await svc().sync()).toEqual({
      received: 1,
      created: 1,
      updated: 0,
      removed: 0,
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://calendar.test:8030/feed');
    expect(init.headers).toEqual({
      authorization: 'Bearer test-external-calendar-token-0123456789',
    });
    expect(findUser).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: 'tester@example.com' } }),
    );
    expect(create).toHaveBeenCalledWith({
      data: {
        user_id: 7,
        source: EXTERNAL_SOURCE,
        external_id: 'a-1',
        type: 'task',
        notify: true,
        date: new Date('2027-01-05T00:00:00Z'),
        title: '서류 내기',
        memo: '메모',
        done: false,
      },
    });
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  // 예전에는 완료한 할 일이 목록에서 빠져 캘린더에서 지워졌다 — 완료는 지우지 않고 표시만 바꾼다
  it('완료로 온 일정은 완료로 만들고, 완료 여부만 바뀌어도 고친다', async () => {
    rows = [row(1, 'was-open'), row(2, 'still-done', { done: true })];
    fetchMock.mockResolvedValue(
      reply(200, {
        items: [
          {
            id: 'new-done',
            date: '2027-01-05',
            title: '서류 내기',
            memo: null,
            done: true,
          },
          {
            id: 'was-open',
            date: '2027-01-05',
            title: '서류 내기',
            memo: null,
            done: true,
          },
          {
            id: 'still-done',
            date: '2027-01-05',
            title: '서류 내기',
            memo: null,
            done: true,
          },
        ],
      }),
    );
    expect(await svc().sync()).toEqual({
      received: 3,
      created: 1,
      updated: 1,
      removed: 0,
    });
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ external_id: 'new-done', done: true }),
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: expect.objectContaining({ done: true, deleted_at: null }),
    });
  });

  it('같으면 건드리지 않고, 바뀐 것은 고치고, 지운 것이 다시 오면 되살리고, 빠진 것은 지운다', async () => {
    rows = [
      row(1, 'same'),
      row(2, 'moved'),
      row(3, 'back', { deleted_at: new Date('2026-12-01T00:00:00Z') }),
      row(4, 'gone'),
      row(5, 'already-gone', { deleted_at: new Date('2026-12-01T00:00:00Z') }),
    ];
    fetchMock.mockResolvedValue(
      reply(200, {
        items: [
          { id: 'same', date: '2027-01-05', title: '서류 내기', memo: null },
          { id: 'moved', date: '2027-01-09', title: '서류 내기', memo: null },
          { id: 'back', date: '2027-01-05', title: '서류 내기', memo: null },
        ],
      }),
    );
    expect(await svc().sync()).toEqual({
      received: 3,
      created: 0,
      updated: 2,
      removed: 1,
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: 2 },
      data: {
        date: new Date('2027-01-09T00:00:00Z'),
        title: '서류 내기',
        memo: null,
        done: false,
        deleted_at: null,
      },
    });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 3 } }),
    );
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: { in: [4] } },
      data: { deleted_at: expect.any(Date) },
    });
  });

  it('대소문자만 바뀐 id 는 같은 일정으로 본다 — 새로 만들거나 지우지 않는다', async () => {
    rows = [row(1, 'exit-todo-1')];
    fetchMock.mockImplementation(async () =>
      reply(200, {
        items: [
          {
            id: 'EXIT-todo-1',
            date: '2027-01-05',
            title: '서류 내기',
            memo: null,
          },
        ],
      }),
    );
    expect(await svc().sync()).toEqual({
      received: 1,
      created: 0,
      updated: 0,
      removed: 0,
    });
  });

  it('빈 목록이면 받아 온 일정을 모두 지운다 — 바뀐 것이 없으면 트랜잭션도 열지 않는다', async () => {
    fetchMock.mockImplementation(async () => reply(200, { items: [] }));
    expect((await svc().sync()).removed).toBe(0);
    expect(transaction).not.toHaveBeenCalled();
    rows = [row(1, 'a')];
    expect((await svc().sync()).removed).toBe(1);
  });

  it('응답이 실패하거나 모양이 틀리면 아무것도 바꾸지 않고 던진다', async () => {
    rows = [row(1, 'a')];
    fetchMock.mockResolvedValueOnce(reply(404, { message: 'x' }));
    await expect(svc().sync()).rejects.toThrow('응답 404');
    fetchMock.mockResolvedValueOnce(
      reply(200, { items: [{ id: 'a', date: '2027-02-30', title: 'x' }] }),
    );
    await expect(svc().sync()).rejects.toThrow('모양이 다름');
    expect(transaction).not.toHaveBeenCalled();
  });

  // 2026-12-30 06:35 — 내놓는 앱이 배포로 다시 켜지는 중이라 연결이 거부돼 그 회차가 실패로 남았다
  describe('연결 실패', () => {
    const refused = () =>
      new TypeError('fetch failed', {
        cause: new Error('connect ECONNREFUSED'),
      });
    beforeEach(() => {
      jest.useFakeTimers();
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it('30초 뒤 다시 불러 성공하면 그대로 맞춘다', async () => {
      fetchMock
        .mockRejectedValueOnce(refused())
        .mockResolvedValueOnce(
          reply(200, { items: [{ id: 'a', date: '2027-01-05', title: 'x' }] }),
        );
      const result = svc()
        .sync()
        .catch((e: unknown) => e);
      await jest.advanceTimersByTimeAsync(29_000);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(1_000);
      expect(await result).toMatchObject({ received: 1, created: 1 });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('시간 초과도, 응답 본문을 받다가 끊겨도 다시 부른다', async () => {
      const broken = new Response(
        new ReadableStream({
          start: (c) => c.error(new TypeError('terminated')),
        }),
        { status: 200 },
      );
      fetchMock
        .mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'))
        .mockResolvedValueOnce(broken)
        .mockResolvedValueOnce(reply(200, { items: [] }));
      const result = svc()
        .sync()
        .catch((e: unknown) => e);
      await jest.advanceTimersByTimeAsync(60_000);
      expect(await result).toMatchObject({ received: 0 });
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it('두 번 더 불러도 안 되면 원래 오류를 던지고 아무것도 바꾸지 않는다', async () => {
      rows = [row(1, 'a')];
      fetchMock.mockImplementation(async () => {
        throw refused();
      });
      const result = svc()
        .sync()
        .catch((e: unknown) => e);
      await jest.advanceTimersByTimeAsync(60_000);
      expect(await result).toMatchObject({ message: 'fetch failed' });
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(transaction).not.toHaveBeenCalled();
    });

    it('응답이 온 실패(401)는 다시 부르지 않는다', async () => {
      fetchMock.mockResolvedValue(reply(401, {}));
      await expect(svc().sync()).rejects.toThrow('응답 401');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it('넣을 사용자가 없으면 부르지도 않고 던진다', async () => {
    findUser.mockResolvedValue(null);
    await expect(svc().sync()).rejects.toThrow('사용자가 없음');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('parseFeed', () => {
  it('제목 · 메모를 칸 길이에 맞춰 자르고 빈 메모는 null', () => {
    const [it] = parseFeed({
      items: [
        { id: 'a', date: '2027-01-05', title: '가'.repeat(250), memo: '' },
      ],
    });
    expect(Array.from(it.title)).toHaveLength(200);
    expect(it.title.endsWith('…')).toBe(true);
    expect(it.memo).toBeNull();
    const [m] = parseFeed({
      items: [
        { id: 'a', date: '2027-01-05', title: 'x', memo: '나'.repeat(400) },
      ],
    });
    expect(Array.from(m.memo!)).toHaveLength(300);
  });

  it('done 이 없으면 끝나지 않은 것으로 본다 — 완료 여부를 보내기 전 모양도 받는다', () => {
    const [a, b] = parseFeed({
      items: [
        { id: 'a', date: '2027-01-05', title: 'x' },
        { id: 'b', date: '2027-01-05', title: 'y', done: true },
      ],
    });
    expect(a.done).toBe(false);
    expect(b.done).toBe(true);
    expect(() =>
      parseFeed({
        items: [{ id: 'a', date: '2027-01-05', title: 'x', done: 'yes' }],
      }),
    ).toThrow('모양이 다름');
  });

  it('items 가 없거나 id 가 겹치거나 빈 제목이면 던진다', () => {
    expect(() => parseFeed({})).toThrow('items');
    expect(() => parseFeed(null)).toThrow('items');
    expect(() =>
      parseFeed({
        items: [
          { id: 'a', date: '2027-01-05', title: 'x' },
          { id: 'a', date: '2027-01-06', title: 'y' },
        ],
      }),
    ).toThrow('겹침');
    // 공백이 든 id · DATE 범위 밖 연도는 모양이 틀림
    expect(() =>
      parseFeed({ items: [{ id: 'a ', date: '2027-01-05', title: 'x' }] }),
    ).toThrow('모양이 다름');
    expect(() =>
      parseFeed({ items: [{ id: 'a', date: '0500-01-05', title: 'x' }] }),
    ).toThrow('모양이 다름');
    // DB 정렬 규칙이 대소문자를 같게 보므로 대소문자만 다른 id 도 겹침
    expect(() =>
      parseFeed({
        items: [
          { id: 'a', date: '2027-01-05', title: 'x' },
          { id: 'A', date: '2027-01-06', title: 'y' },
        ],
      }),
    ).toThrow('겹침');
    expect(() =>
      parseFeed({ items: [{ id: 'a', date: '2027-01-05', title: ' ' }] }),
    ).toThrow('모양이 다름');
    expect(() =>
      parseFeed({ items: [{ id: 'a', date: '2027-1-5', title: 'x' }] }),
    ).toThrow('모양이 다름');
  });
});
