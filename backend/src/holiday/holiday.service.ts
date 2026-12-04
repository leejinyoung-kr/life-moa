import { Injectable, Logger } from '@nestjs/common';
import { env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

export interface HolidayDto {
  date: Date;
  name: string;
  isSubstitute: boolean;
}

// 공공데이터포털 특일 정보(SpcdeInfoService) getRestDeInfo 응답 item — 대체공휴일 포함 관공서 휴일 전체
interface SpcdeItem {
  locdate: number | string; // YYYYMMDD
  dateName: string;
  isHoliday: 'Y' | 'N';
}

// getRestDeInfo JSON 응답 — item 은 1건이면 객체, 여러 건이면 배열, 0건이면 items 가 빈 문자열
interface SpcdeResponse {
  response?: {
    header?: { resultCode?: string | number; resultMsg?: string };
    body?: { items?: { item?: SpcdeItem | SpcdeItem[] } };
  };
}

@Injectable()
export class HolidayService {
  private readonly logger = new Logger(HolidayService.name);

  constructor(private prisma: PrismaService) {}

  // 조회 범위(연도가 걸쳐도 됨)에 해당하는 공휴일 목록 — 연도별 캐시 우선, 없으면 외부 API에서 가져와 캐싱
  async getForRange(range: { gte: Date; lt: Date }): Promise<HolidayDto[]> {
    const years: number[] = [];
    for (
      let y = range.gte.getUTCFullYear();
      y <= range.lt.getUTCFullYear();
      y++
    )
      years.push(y);
    const lists = await Promise.all(years.map((y) => this.getForYear(y)));
    return lists.flat().filter((h) => h.date >= range.gte && h.date < range.lt);
  }

  // 연도별 공휴일 조회 — DB 캐시가 있으면 그대로, 없으면 API에서 가져와 캐싱 후 반환
  async getForYear(year: number): Promise<HolidayDto[]> {
    const cached = await this.prisma.holiday.findMany({ where: { year } });
    if (cached.length) {
      return cached.map((h) => ({
        date: h.date,
        name: h.name,
        isSubstitute: h.is_substitute,
      }));
    }
    return this.fetchAndCache(year);
  }

  // 공휴일 연동이 켜져 있는지(API 키 있음)
  get enabled(): boolean {
    return !!env.HOLIDAY_API_KEY;
  }

  // 사전 캐싱용 — 캐시가 있어도 API 에서 새로 받아 그 해 목록을 바꾼다(임시공휴일 · 정정 반영). 실패는 던진다.
  // 새 목록이 비었으면(아직 발표 전 등) 기존 캐시를 지우지 않는다. 저장한 건수를 돌려준다
  async refreshYear(year: number): Promise<number> {
    const apiKey = env.HOLIDAY_API_KEY;
    if (!apiKey) return 0;
    const items = await this.fetchFromApi(year, apiKey);
    if (!items.length) return 0;
    await this.prisma.$transaction([
      this.prisma.holiday.deleteMany({ where: { year } }),
      this.prisma.holiday.createMany({
        data: items.map((i) => ({
          date: i.date,
          name: i.name,
          is_substitute: i.isSubstitute,
          year,
        })),
        skipDuplicates: true,
      }),
    ]);
    return items.length;
  }

  // 공공데이터포털 API 호출 → DB 캐싱 (키 미설정/API 실패 시 빈 배열 — 캘린더 자체는 정상 동작)
  private async fetchAndCache(year: number): Promise<HolidayDto[]> {
    const apiKey = env.HOLIDAY_API_KEY;
    if (!apiKey) return [];
    try {
      const items = await this.fetchFromApi(year, apiKey);
      if (items.length) {
        await this.prisma.holiday.createMany({
          data: items.map((i) => ({
            date: i.date,
            name: i.name,
            is_substitute: i.isSubstitute,
            year,
          })),
          skipDuplicates: true,
        });
      }
      return items;
    } catch (err) {
      this.logger.warn(`${year}년 공휴일 조회 실패: ${(err as Error).message}`);
      return [];
    }
  }

  // 한 해 공휴일을 API 에서 받는다 — HTTP 오류와 본문 결과 코드 오류는 던진다(캘린더 쪽은 fetchAndCache 가 빈 목록으로 바꾼다)
  private async fetchFromApi(
    year: number,
    apiKey: string,
  ): Promise<HolidayDto[]> {
    const url = `https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo?solYear=${year}&ServiceKey=${apiKey}&_type=json&numOfRows=100`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`공휴일 API 응답 ${res.status}`);
    const json = (await res.json()) as SpcdeResponse | null;
    // 공공데이터포털은 키 미등록 · 호출 한도 같은 오류도 HTTP 200 에 결과 코드로 돌려준다 — 정상은 '00'
    const code = json?.response?.header?.resultCode;
    if (code !== undefined && String(code) !== '00')
      throw new Error(
        `공휴일 API 결과 코드 ${code} ${json?.response?.header?.resultMsg ?? ''}`.trim(),
      );
    const raw = json?.response?.body?.items?.item;
    const list: SpcdeItem[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
    return list.map((it) => ({
      date: parseLocdate(it.locdate),
      name: String(it.dateName),
      isSubstitute: String(it.dateName).includes('대체'),
    }));
  }
}

// YYYYMMDD(숫자/문자) → UTC Date
function parseLocdate(locdate: number | string): Date {
  const s = String(locdate);
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(4, 6));
  const d = Number(s.slice(6, 8));
  return new Date(Date.UTC(y, m - 1, d));
}
