import { BadRequestException, Injectable, Logger } from '@nestjs/common';

const FRANKFURTER_EXCHANGE_RATE_API = 'https://api.frankfurter.app/latest';
const EXCHANGE_RATE_CACHE_TTL_MS = 10 * 60 * 1000; // 환율은 10분 캐시 (요청마다 외부 API 호출 방지)
const FETCH_TIMEOUT_MS = 5_000; // 주소마다 2초씩 접속해 본다(config/network.ts) — 두 번째 주소까지는 기다린다
const RETRY_AFTER_MS = 60_000; // 화면용 조회가 실패하면 이만큼은 다시 부르지 않는다 — 막힌 동안 화면마다 몇 초씩 기다리지 않게
const LAST_RATE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 이보다 오래된 환율은 화면에도 쓰지 않는다

// frankfurter 환율 응답 — rates[통화] = 환율
interface FrankfurterResponse {
  rates?: Record<string, number>;
}

// 환율 조회 (frankfurter.app — 키 불필요) — 달러 구독 원화 환산 · 대시보드. 2026-11 투자 시세 조회(PriceLookupService)에서 떼어 냈다 (ADR 0011)
@Injectable()
export class ExchangeRateService {
  private readonly logger = new Logger(ExchangeRateService.name);
  private readonly cache = new Map<
    string,
    { rate: number; fetchedAt: number }
  >();
  private readonly inFlight = new Map<string, Promise<number>>();
  private readonly failedAt = new Map<string, number>();

  // from → to 환율 (10분 캐시). 실패하면 던진다 — 가계부에 남는 금액처럼 그날 환율이어야 하는 곳에 쓴다
  async getExchangeRate(from: string, to: string): Promise<number> {
    const key = `${from}_${to}`;
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.fetchedAt < EXCHANGE_RATE_CACHE_TTL_MS)
      return cached.rate;

    // 대시보드가 환율 쓰는 API 둘을 같이 부른다 — 먼저 나간 조회를 같이 기다린다
    let pending = this.inFlight.get(key);
    if (!pending) {
      pending = this.fetchRate(from, to).finally(() =>
        this.inFlight.delete(key),
      );
      this.inFlight.set(key, pending);
    }
    return pending;
  }

  // 화면 표시용 환율 — 조회가 안 되면 마지막으로 받은 환율(7일 안), 그것도 없으면 null. 던지지 않는다
  async getRateOrLast(from: string, to: string): Promise<number | null> {
    const key = `${from}_${to}`;
    const failedAt = this.failedAt.get(key);
    if (failedAt === undefined || Date.now() - failedAt >= RETRY_AFTER_MS) {
      try {
        return await this.getExchangeRate(from, to);
      } catch (err) {
        this.failedAt.set(key, Date.now());
        const { message, cause } = err as Error & { cause?: { code?: string } };
        this.logger.warn(
          `환율 조회 실패 (${key}) — ${message}${cause?.code ? ` ${cause.code}` : ''}`,
        );
      }
    }
    const last = this.cache.get(key);
    return last && Date.now() - last.fetchedAt <= LAST_RATE_MAX_AGE_MS
      ? last.rate
      : null;
  }

  // 환율 서버를 불러 캐시에 담는다
  private async fetchRate(from: string, to: string): Promise<number> {
    const res = await fetch(
      `${FRANKFURTER_EXCHANGE_RATE_API}?from=${from}&to=${to}`,
      { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
    );
    if (!res.ok) throw new BadRequestException('환율 조회에 실패했습니다.');
    const json = (await res.json()) as FrankfurterResponse | null;
    const rate = Number(json?.rates?.[to]);
    if (!Number.isFinite(rate))
      throw new BadRequestException('환율 조회에 실패했습니다.');

    const key = `${from}_${to}`;
    this.cache.set(key, { rate, fetchedAt: Date.now() });
    this.failedAt.delete(key);
    return rate;
  }
}
