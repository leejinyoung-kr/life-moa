import { ExchangeRateService } from './exchange-rate.service';

// 환율 서버가 안 될 때 — 화면용 조회는 오류 대신 마지막 환율이나 null 을 준다 (2027-01-02 대시보드 500)
describe('ExchangeRateService', () => {
  let fetchMock: jest.SpyInstance;
  let svc: ExchangeRateService;
  const ok = (rate: number) =>
    ({ ok: true, json: async () => ({ rates: { KRW: rate } }) }) as Response;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-02T10:00:00Z'));
    fetchMock = jest.spyOn(globalThis, 'fetch');
    svc = new ExchangeRateService();
    jest.spyOn(svc['logger'], 'warn').mockImplementation();
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('화면용 — 접속이 안 되면 캐시가 지났어도 마지막으로 받은 환율을 준다', async () => {
    fetchMock.mockResolvedValueOnce(ok(1400));
    expect(await svc.getRateOrLast('USD', 'KRW')).toBe(1400);

    jest.advanceTimersByTime(30 * 60_000);
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    expect(await svc.getRateOrLast('USD', 'KRW')).toBe(1400);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('화면용 — 받은 적이 없으면 던지지 않고 null 을 준다', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    expect(await svc.getRateOrLast('USD', 'KRW')).toBeNull();
  });

  it('화면용 — 마지막 환율이 7일을 넘으면 쓰지 않는다', async () => {
    fetchMock.mockResolvedValueOnce(ok(1400));
    await svc.getRateOrLast('USD', 'KRW');

    jest.advanceTimersByTime(7 * 24 * 60 * 60_000 + 1);
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    expect(await svc.getRateOrLast('USD', 'KRW')).toBeNull();
  });

  it('화면용 — 실패한 뒤 1분은 다시 부르지 않고, 지나면 새 환율을 받는다', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    await svc.getRateOrLast('USD', 'KRW');
    await svc.getRateOrLast('USD', 'KRW');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(60_000);
    fetchMock.mockResolvedValueOnce(ok(1410));
    expect(await svc.getRateOrLast('USD', 'KRW')).toBe(1410);
  });

  it('동시에 부르면 환율 서버는 한 번만 부른다', async () => {
    fetchMock.mockResolvedValue(ok(1400));
    const rates = await Promise.all([
      svc.getRateOrLast('USD', 'KRW'),
      svc.getRateOrLast('USD', 'KRW'),
    ]);
    expect(rates).toEqual([1400, 1400]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('가계부 기록용 — 화면이 방금 실패했어도 다시 부르고, 안 되면 옛 환율 대신 던진다', async () => {
    fetchMock.mockResolvedValueOnce(ok(1400));
    await svc.getExchangeRate('USD', 'KRW');

    jest.advanceTimersByTime(30 * 60_000);
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await svc.getRateOrLast('USD', 'KRW');
    await expect(svc.getExchangeRate('USD', 'KRW')).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
