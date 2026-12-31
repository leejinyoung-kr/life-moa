import { describe, expect, it } from 'vitest';
import { groupByDay, periodLabel } from '@/lib/calendar';
import type { CalEvent } from '@/api/calendar';

// 캘린더 날짜 칸 — 기간 일정은 시작일부터 마감일까지 매일, 완료한 일정은 그날 맨 뒤로
const ev = (over: Partial<CalEvent>): CalEvent => ({
  id: 1,
  date: '2027-01-05',
  type: 'task',
  title: '서류',
  memo: null,
  virtual: false,
  ...over,
});

describe('groupByDay', () => {
  it('기간 일정은 시작일부터 마감일까지 날마다 넣되, 보는 달 안으로 자른다', () => {
    const span = [ev({ id: 1, periodStart: '2026-12-30', date: '2027-01-02' })];
    expect(Object.keys(groupByDay(span, '2026-12'))).toEqual(['2026-12-30', '2026-12-31']);
    const jan = groupByDay(span, '2027-01');
    expect(Object.keys(jan)).toEqual(['2027-01-01', '2027-01-02']);
    expect(jan['2027-01-01'][0].id).toBe(1);
  });

  // 마감이 아주 먼 기간(9999년)은 날짜 글자 모양이 바뀌어 끝없이 돌았다 — 보는 달 날수만큼만 돈다
  it('마감이 아주 멀어도 그 달 날수만큼만 넣는다', () => {
    const map = groupByDay([ev({ periodStart: '2027-01-20', date: '9999-12-31' })], '2027-02');
    expect(Object.keys(map)).toHaveLength(28);
  });

  it('하루 일정은 그날만, 같은 날 완료한 일정은 뒤로 보낸다', () => {
    const map = groupByDay([ev({ id: 1, done: true }), ev({ id: 2 }), ev({ id: 3, date: '2027-01-06' })], '2027-01');
    expect(map['2027-01-05'].map((e) => e.id)).toEqual([2, 1]);
    expect(map['2027-01-06'].map((e) => e.id)).toEqual([3]);
  });

  it('시작일이 마감일보다 뒤인 잘못된 값이면 마감일 하루만', () => {
    const map = groupByDay([ev({ periodStart: '2027-01-09' })], '2027-01');
    expect(Object.keys(map)).toEqual(['2027-01-05']);
  });
});

describe('periodLabel', () => {
  it('올해면 월-일 ~ 월-일, 올해가 아닌 날은 연도까지, 기간이 없으면 null', () => {
    const now = new Date(2027, 0, 1);
    expect(periodLabel(ev({ periodStart: '2027-01-02' }), now)).toBe('01-02 ~ 01-05');
    expect(periodLabel(ev({ periodStart: '2026-12-30', date: '2027-01-02' }), now)).toBe('2026-12-30 ~ 01-02');
    expect(periodLabel(ev({}))).toBeNull();
  });
});
