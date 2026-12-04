/**
 * 반복 거래 회차 날짜 계산 유틸 (순수 함수).
 * transaction.service 의 자동 생성(materializeRecurring)에서 사용하며, 단위 테스트 대상이다.
 */

// 반복 규칙 형태
// day: monthly·yearly는 1-31(그 달의 며칠), weekly는 0(일)~6(토), daily는 미사용
// month: yearly에서만 사용(1-12). 미지정 시 시작일의 월을 그대로 따름
export interface RRule {
  cycle: 'daily' | 'monthly' | 'weekly' | 'yearly';
  day: number;
  month?: number;
  weekendAdjust?: 'none' | 'before' | 'after';
}

// Date → 'YYYY-MM-DD' (UTC 기준, @db.Date 는 시각 정보 없음)
export function toDateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

// 평일(월~금) 여부
export function isWeekday(d: Date): boolean {
  const wd = d.getUTCDay();
  return wd !== 0 && wd !== 6;
}

// 반복 회차 식별자 — 월간 'YYYY-MM' / 연간 'YYYY-MM'(월 포함, 같은 해라도 월이 다르면 별개 회차) / 주간·일간 'YYYY-MM-DD'
export function periodOf(d: Date, cycle: string): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  if (cycle === 'weekly' || cycle === 'daily') return toDateStr(d);
  return `${y}-${m}`;
}

// 주말이면 앞/뒤 평일로 보정 (none 은 그대로)
export function adjustWeekend(d: Date, mode?: string): Date {
  const wd = d.getUTCDay(); // 0 일 .. 6 토
  if (mode === 'before') {
    if (wd === 6) d.setUTCDate(d.getUTCDate() - 1);
    else if (wd === 0) d.setUTCDate(d.getUTCDate() - 2);
  } else if (mode === 'after') {
    if (wd === 6) d.setUTCDate(d.getUTCDate() + 2);
    else if (wd === 0) d.setUTCDate(d.getUTCDate() + 1);
  }
  return d;
}

// 해당 (연,월)의 기준일 날짜 — 말일 초과 시 말일로 클램프 + 주말 보정
export function monthlyDate(
  y: number,
  m: number,
  day: number,
  adj?: string,
): Date {
  const dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return adjustWeekend(new Date(Date.UTC(y, m, Math.min(day, dim))), adj);
}

// 템플릿 기준 i번째 회차 날짜
export function nthOccurrence(base: Date, rule: RRule, i: number): Date {
  const y = base.getUTCFullYear();
  const m = base.getUTCMonth();
  const day = rule.day || base.getUTCDate();
  if (rule.cycle === 'daily') {
    // 평일(월~금)만 카운트 — 0번째는 시작일부터 첫 평일(시작일이 주말이면 다음 월요일), 그 뒤 i번째 평일
    const d = new Date(base);
    while (!isWeekday(d)) d.setUTCDate(d.getUTCDate() + 1);
    let remaining = i;
    while (remaining > 0) {
      d.setUTCDate(d.getUTCDate() + 1);
      if (isWeekday(d)) remaining--;
    }
    return d;
  }
  if (rule.cycle === 'weekly') {
    // 시작일 이후 첫 번째 해당 요일(rule.day)을 0번째 회차로 보고, 7*i일씩 더한다
    const anchor = new Date(base);
    const delta = (rule.day - anchor.getUTCDay() + 7) % 7;
    anchor.setUTCDate(anchor.getUTCDate() + delta + 7 * i);
    return adjustWeekend(anchor, rule.weekendAdjust);
  }
  if (rule.cycle === 'yearly') {
    const month = rule.month ? rule.month - 1 : m; // 미지정 시 시작일의 월
    return monthlyDate(y + i, month, day, rule.weekendAdjust);
  }
  return monthlyDate(y, m + i, day, rule.weekendAdjust); // monthly
}

// 회차를 날짜순으로 끝없이 낸다 — 날짜는 주말 보정 뒤 실행일, period 는 회차 키(월간·연간은 보정 전 기준월, 주간·일간은 실행일).
// 시작일보다 이른 회차는 건너뛴다. 부르는 쪽이 날짜가 지나면 멈춘다
export function* occurrences(
  base: Date,
  rule: RRule,
): Generator<{ date: Date; period: string }> {
  if (rule.cycle === 'daily') {
    // 회차마다 처음부터 세면 느려서 하루씩 나아간다
    const d = new Date(base);
    for (;;) {
      if (isWeekday(d)) yield { date: new Date(d), period: toDateStr(d) };
      d.setUTCDate(d.getUTCDate() + 1);
    }
  }
  for (let i = 0; ; i++) {
    const date = nthOccurrence(base, rule, i);
    if (date < base) continue;
    let period: string;
    if (rule.cycle === 'weekly') period = toDateStr(date);
    else {
      const y = base.getUTCFullYear();
      const nominal =
        rule.cycle === 'yearly'
          ? new Date(
              Date.UTC(
                y + i,
                rule.month ? rule.month - 1 : base.getUTCMonth(),
                1,
              ),
            )
          : new Date(Date.UTC(y, base.getUTCMonth() + i, 1));
      period = periodOf(nominal, rule.cycle);
    }
    yield { date, period };
  }
}

// 설정의 last_period(마지막으로 만든 회차) → 처리 기준선 날짜. 이 날짜까지의 회차는 다시 만들지 않는다.
// 지금은 실행일(YYYY-MM-DD)을 적는다. 옛 형식(월 YYYY-MM · 연 YYYY)은 그 기간의 마지막 날로 본다
// 기준선이 새 형식(실제로 만든 실행일 YYYY-MM-DD)인지 — 옛 형식(월 · 연)은 그 기간 끝날로 어림한 값이다
export function isDayMark(lastPeriod: string | null | undefined): boolean {
  return !!lastPeriod && /^\d{4}-\d{2}-\d{2}$/.test(lastPeriod);
}

export function markOf(lastPeriod: string | null | undefined): Date | null {
  if (!lastPeriod) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(lastPeriod))
    return new Date(`${lastPeriod}T00:00:00.000Z`);
  const ym = /^(\d{4})-(\d{2})$/.exec(lastPeriod);
  if (ym) return new Date(Date.UTC(Number(ym[1]), Number(ym[2]), 0));
  const y = /^(\d{4})$/.exec(lastPeriod);
  if (y) return new Date(Date.UTC(Number(y[1]), 11, 31));
  return null;
}

// 'YYYY-MM' → 해당 월 [시작, 다음달 시작) 범위
export function monthRange(month: string): { gte: Date; lt: Date } {
  const [y, m] = month.split('-').map(Number);
  const gte = new Date(Date.UTC(y, m - 1, 1));
  const lt = new Date(Date.UTC(y, m, 1));
  return { gte, lt };
}
