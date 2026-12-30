import type { CalEvent, EvType, RecurFreq, VirtSource } from '@/api/calendar';

export const RECUR_FREQ_LABEL: Record<RecurFreq, string> = {
  none: '반복 없음',
  weekly: '매주',
  monthly: '매월',
  yearly: '매년',
};

export const RECUR_FREQ_OPTIONS: { value: RecurFreq; label: string }[] = [
  { value: 'none', label: '반복 없음' },
  { value: 'weekly', label: '매주' },
  { value: 'monthly', label: '매월' },
  { value: 'yearly', label: '매년' },
];

// 음력 일정은 "매년" 반복만 의미가 있음(음력 매주/매월 반복은 지원하지 않음)
export const LUNAR_RECUR_FREQ_OPTIONS: { value: RecurFreq; label: string }[] = [
  { value: 'none', label: '반복 없음' },
  { value: 'yearly', label: '매년' },
];

// sourceType → 한글 라벨 + 원본 페이지 경로 (예적금은 가계부의 그 탭)
export const VIRT_SOURCE_META: Record<VirtSource, { label: string; path: string }> = {
  subscription: { label: '구독', path: '/subscriptions' },
  saving: { label: '예적금', path: '/transactions?tab=savings' },
  holiday: { label: '공휴일', path: '' },
};

export const EV_TYPE_LABEL: Record<EvType, string> = {
  pay: '구독 결제',
  due: '입금 · 만기',
  exp: '서류 만료',
  task: '할일',
  holiday: '공휴일',
};

// 입력 폼 유형 옵션 (코드 ↔ 라벨)
export const EV_TYPE_OPTIONS: { value: EvType; label: string }[] = [
  { value: 'pay', label: '구독 결제' },
  { value: 'due', label: '입금 · 만기' },
  { value: 'exp', label: '서류 만료' },
  { value: 'task', label: '할일' },
];

// 범례 (그리드 표식)
export const EV_LEGEND: { type: EvType; label: string }[] = EV_TYPE_OPTIONS.map((o) => ({
  type: o.value,
  label: o.label,
}));

// 'YYYY-MM-DD' 다음 날 (UTC 로 계산 — 서머타임 · 시간대와 무관하게 하루씩)
function nextDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

// 'YYYY-MM' 의 첫날 · 마지막 날
function monthBounds(month: string): [string, string] {
  const [y, m] = month.split('-').map(Number);
  return [`${month}-01`, new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)];
}

// 일정이 보이는 날들 — 기간 일정은 시작일부터 마감일(date)까지를 보는 달 안으로 잘라서(먼 마감일도 그 달 날수만큼만 돈다), 아니면 그날 하루
function eventDays(ev: CalEvent, month: string): string[] {
  if (!ev.periodStart || ev.periodStart >= ev.date) return [ev.date];
  const [first, last] = monthBounds(month);
  const from = ev.periodStart > first ? ev.periodStart : first;
  const to = ev.date < last ? ev.date : last;
  const days: string[] = [];
  for (let d = from; d <= to; d = nextDay(d)) days.push(d);
  return days;
}

// 보는 달(YYYY-MM)의 날짜별 일정 묶음 — 기간 일정은 날마다 넣고, 한 날 안에서는 끝나지 않은 일정이 먼저
export function groupByDay(events: CalEvent[], month: string): Record<string, CalEvent[]> {
  const map: Record<string, CalEvent[]> = {};
  for (const ev of events) for (const day of eventDays(ev, month)) (map[day] ??= []).push(ev);
  for (const list of Object.values(map)) list.sort((a, b) => Number(!!a.done) - Number(!!b.done));
  return map;
}

// 기간 표시 「1/2 ~ 1/5」 — 해가 바뀌면 연도까지, 기간이 없으면 null
export function periodLabel(ev: CalEvent): string | null {
  if (!ev.periodStart) return null;
  const [sy, sm, sd] = ev.periodStart.split('-').map(Number);
  const [ey, em, ed] = ev.date.split('-').map(Number);
  return sy === ey ? `${sm}/${sd} ~ ${em}/${ed}` : `${sy}/${sm}/${sd} ~ ${ey}/${em}/${ed}`;
}

// 남은 일수 → D-day 라벨 (오늘/내일/D-n, 지난 날은 n일 전)
export function ddLabel(days: number): string {
  if (days < 0) return `${-days}일 전`;
  if (days === 0) return '오늘';
  if (days === 1) return '내일';
  return `D-${days}`;
}
