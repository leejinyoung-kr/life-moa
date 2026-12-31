import { describe, expect, it } from 'vitest';
import { dateTime, isoDate, shortDate, shortDateDow } from '../../lib/date';

// 「올해」 를 고정한다 — 실제 시계에 기대면 해가 바뀔 때 깨진다
const now = new Date(2026, 11, 31);
// 이 기기 시간대의 시각을 ISO 로 (CI 는 UTC, 개발 PC 는 한국 시간)
const iso = (y: number, m: number, d: number, h: number, min: number, s = 0) =>
  new Date(y, m - 1, d, h, min, s).toISOString();

describe('화면 날짜', () => {
  it('올해면 연도를 뺀다', () => {
    expect(shortDate('2026-06-05', now)).toBe('06-05');
    expect(shortDate('2025-06-05', now)).toBe('2025-06-05');
    expect(shortDate('2027-01-01', now)).toBe('2027-01-01');
  });

  it('요일을 붙인다', () => {
    expect(shortDateDow('2026-11-28', now)).toBe('11-28 (토)');
  });

  it('시각은 이 기기 시간대의 날짜 · 분까지', () => {
    expect(isoDate(iso(2026, 11, 28, 0, 5), now)).toBe('11-28');
    expect(dateTime(iso(2026, 11, 28, 9, 5), { now })).toBe('11-28 09:05');
    expect(dateTime(iso(2025, 11, 28, 19, 51, 7), { now, seconds: true })).toBe('2025-11-28 19:51:07');
  });
});
