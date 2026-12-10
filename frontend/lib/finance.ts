/**
 * 가계부(수입/지출·예적금) 공통 타입 · 라벨맵 · 포맷 유틸.
 * 백엔드 응답 DTO 와 1:1 대응한다.
 */

// ── 타입 ────────────────────────────────────────────────────────

// /categories API 응답 DTO
export interface Category {
  id: number;
  domain: string;
  code: string;
  label: string;
  parentCode: string | null; // 소분류면 대분류 code, 대분류·단일계층이면 null
  sortOrder: number;
  isActive: boolean;
}

// 선택지 — 사용 중인 항목 뒤에 기존 값(비활성이어도)을 붙인다. 수정 창을 열고 저장만 해도 값이 바뀌지 않고, 기본값([0])은 늘 사용 중인 항목
export function activeWith(all: Category[], ...keep: (string | null | undefined)[]): Category[] {
  return [...all.filter((c) => c.isActive), ...all.filter((c) => !c.isActive && keep.includes(c.code))];
}

// 2계층 카테고리 선택지 — 기존 소분류가 비활성이면 그 소분류와 대분류를 남긴다
export function categoryOptions(
  all: Category[],
  keepLeaf?: string | null,
): { parents: Category[]; leaves: Category[] } {
  const keepParent = keepLeaf ? all.find((c) => c.code === keepLeaf)?.parentCode : undefined;
  return {
    parents: activeWith(
      all.filter((c) => !c.parentCode),
      keepParent,
    ),
    leaves: activeWith(
      all.filter((c) => c.parentCode),
      keepLeaf,
    ),
  };
}

// 값이 고정(백엔드 enum)인 유형의 선택지 — 라벨 · 순서 · 숨김은 코드 관리를 따르고, 코드 관리에 없는 고정 값은 고정 라벨로 뒤에 붙인다.
// 코드 관리에서 새 코드를 추가해도 백엔드가 받지 못하므로 고정 값에 없는 코드는 빼낸다
export function enumOptions<T extends string>(
  fixed: Record<T, string>,
  all: Category[],
  keep?: T,
): { value: T; label: string }[] {
  const listed = new Set(all.map((c) => c.code));
  return [
    ...activeWith(all, keep)
      .filter((c) => c.code in fixed)
      .map((c) => ({ value: c.code as T, label: c.label })),
    ...(Object.keys(fixed) as T[]).filter((k) => !listed.has(k)).map((k) => ({ value: k, label: fixed[k] })),
  ];
}

// 고정 값의 화면 라벨 — 코드 관리 라벨(비활성 포함), 없으면 고정 라벨
export function enumLabel<T extends string>(fixed: Record<T, string>, all: Category[], value: T): string {
  return all.find((c) => c.code === value)?.label ?? fixed[value] ?? value;
}

export type TransactionType = 'income' | 'expense' | 'transfer';
export type RecurringCycle = 'daily' | 'monthly' | 'weekly' | 'yearly';
export type WeekendAdjust = 'none' | 'before' | 'after';
// 자산이동(transfer) 누적 대상 — 거래 저장 시 지정하면 대상 잔액에 자동 반영됨
export type TransferTarget = 'saving' | 'investment';

export interface RecurringRule {
  cycle: RecurringCycle;
  /** 매월·매년: 1-31일(그 달의 며칠), 매주: 0(일)~6(토), 매일: 미사용 */
  day: number;
  /** 매년에서만 사용(1-12). 미지정 시 시작일의 월을 그대로 따름 */
  month?: number;
  weekendAdjust: WeekendAdjust;
}

export interface Transaction {
  id: number;
  type: TransactionType;
  date: string; // YYYY-MM-DD
  title: string;
  category: string; // 코드
  amount: number;
  payMethod: string;
  memo: string | null;
  recurringScheduleId: number | null; // 자동이체 설정으로 생성된 회차면 그 설정 id
  subscriptionId: number | null; // 구독 결제일이 지나 자동 등록된 내역이면 그 구독 id
  targetType: TransferTarget | null; // 자산이동 누적 대상 종류 (transfer 전용)
  targetId: number | null; // 자산이동 누적 대상 id
}

// 거래 즐겨찾기 — 수입/지출만, 날짜 없이 저장해 두고 오늘 날짜로 불러온다
export interface TransactionFavorite {
  id: number;
  type: 'income' | 'expense';
  title: string;
  category: string; // 코드
  amount: number;
  payMethod: string;
  memo: string | null;
}

export interface TransactionSummary {
  month: string | null;
  income: number;
  expense: number;
  transfer: number;
  realSpend: number;
  balance: number;
}

export interface TrendBucket {
  month: string;
  label: string;
  total: number;
}

// 한 달 지출 대분류 상위 5 — ratio 는 그 달 지출 전체 대비 0 ~ 1
export interface CategoryTop {
  month: string;
  months: string[]; // 지출이 있는 달(이번 달 제외, 최근 순) — 달 선택 목록
  total: number;
  items: { code: string; label: string; amount: number; ratio: number }[];
}

export type SavingType = 'savings' | 'deposit' | 'subscription' | 'etc';

export interface Saving {
  id: number;
  bank: string;
  name: string;
  type: SavingType;
  interestRate: number;
  monthlyAmount: number;
  startDate: string;
  maturityDate: string | null;
  balance: number;
  memo: string | null;
}

export interface SavingSummary {
  totalBalance: number;
  monthlyDeposit: number;
  avgRate: number;
  maturityNear: number;
}

// 자동이체 설정(자동 생성 규칙) — 거래(kind=transaction). GET /recurring-schedules 응답 DTO
export interface RecurringSchedule {
  id: number;
  kind: 'transaction';
  rule: RecurringRule;
  startDate: string; // YYYY-MM-DD
  lastPeriod: string | null;
  active: boolean;
  nextRunDate: string | null; // 다음 실행(생성) 예정일 — 목록 표시용

  txType: TransactionType | null;
  title: string | null;
  category: string | null;
  amount: number | null;
  payMethod: string | null;
  memo: string | null;
  targetType: TransferTarget | null;
  targetId: number | null;
}

// ── 라벨맵 (코드 ↔ 화면 표시) ────────────────────────────────────
export const TX_TYPE_LABEL: Record<TransactionType, string> = {
  income: '수입',
  expense: '지출',
  transfer: '자산이동',
};

// investment 는 옛 투자 계좌 — 2026-11 투자 기능을 주식모아로 옮긴 뒤로는 새로 고를 수 없고, 옛 거래에 연결 없이 남는다 (ADR 0011)
export const TRANSFER_TARGET_LABEL: Record<TransferTarget, string> = {
  saving: '예적금',
  investment: '증권 계좌',
};

// 폼에서 고를 수 있는 이동 대상
export const TRANSFER_TARGET_CHOICES: TransferTarget[] = ['saving'];

// 폼에 채울 이동 대상 — 고를 수 없는 옛 대상(investment)은 「연동 없음」(빈 값)으로
export function choosableTarget(t: TransferTarget | null | undefined): TransferTarget | '' {
  return t && TRANSFER_TARGET_CHOICES.includes(t) ? t : '';
}

export const CYCLE_LABEL: Record<RecurringCycle, string> = {
  daily: '매일',
  monthly: '매월',
  weekly: '매주',
  yearly: '매년',
};

export const WEEKEND_ADJUST_LABEL: Record<WeekendAdjust, string> = {
  none: '조정 안 함',
  before: '전 금요일',
  after: '다음 월요일',
};

export const WEEKDAY_LABEL = ['일', '월', '화', '수', '목', '금', '토'];

// 반복 규칙 요약 — "매일(평일만)" / "매월 5일" / "매주 화요일" / "매년 3월 15일"
export function recurringRuleSummary(rule: RecurringRule): string {
  if (rule.cycle === 'daily') return '매일 (평일만)';
  if (rule.cycle === 'weekly') return `매주 ${WEEKDAY_LABEL[rule.day]}요일`;
  if (rule.cycle === 'yearly' && rule.month) return `매년 ${rule.month}월 ${rule.day}일`;
  return `${CYCLE_LABEL[rule.cycle]} ${rule.day}일`;
}

export const SAVING_TYPE_LABEL: Record<SavingType, string> = {
  savings: '적금',
  deposit: '예금',
  subscription: '청약',
  etc: '기타',
};

// ── 포맷 유틸 ────────────────────────────────────────────────────
// 원화 표시 (₩1,234,000 · 음수는 -₩1,234,000) — 부호를 따로 붙이는 곳은 Math.abs 로 넘긴다. 원 아래는 반올림(평균단가 계산 등에서 소수가 생긴다)
export function won(n: number): string {
  const r = Math.round(n);
  return `${r < 0 ? '-' : ''}₩${Math.abs(r).toLocaleString('ko-KR')}`;
}

// 만 원 단위로 줄인 금액 (7,312,000 → "731만") — 막대 이름표처럼 좁은 자리용
export function manwon(n: number): string {
  return `${Math.round(n / 10000).toLocaleString('ko-KR')}만`;
}

// 달러 표시 ($1,234.56)
export function usd(n: number): string {
  return `$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// 부호 포함 원화 (수입 +, 지출/저축이동 -)
export function signedWon(type: TransactionType, n: number): string {
  const sign = type === 'income' ? '+' : '-';
  return `${sign}${won(Math.abs(n))}`;
}

// YYYY-MM-DD → YYYY.MM.DD
export function dotDate(d: string): string {
  return d.replaceAll('-', '.');
}

// 만기 예상금액 — 예금: 단리, 적금: 현재 잔액 + 남은 회차 월납입 단리 합산. 청약·기타·만기일 없음은 null
export function calcMaturityAmount(saving: Saving): number | null {
  if (!saving.maturityDate) return null;
  if (saving.type === 'subscription' || saving.type === 'etc') return null;
  const start = new Date(`${saving.startDate}T00:00:00`);
  const maturity = new Date(`${saving.maturityDate}T00:00:00`);
  const rate = saving.interestRate / 100;
  if (saving.type === 'deposit') {
    const days = (maturity.getTime() - start.getTime()) / 86400000;
    if (days <= 0) return null;
    return Math.round(saving.balance * (1 + (rate * days) / 365));
  }
  // savings: 오늘 기준 현재 잔액에 남은 회차분(월납입 단리)만 더함 — 이미 납입한 회차는 balance에 반영되어 있다고 가정
  const today = new Date(new Date().toDateString());
  if (maturity <= today) return Math.round(saving.balance);
  const remaining = (maturity.getFullYear() - today.getFullYear()) * 12 + (maturity.getMonth() - today.getMonth());
  if (remaining <= 0 || saving.monthlyAmount <= 0) return Math.round(saving.balance);
  const futurePrincipal = saving.monthlyAmount * remaining;
  const futureInterest = saving.monthlyAmount * ((remaining * (remaining + 1)) / 2) * (rate / 12);
  return Math.round(saving.balance + futurePrincipal + futureInterest);
}

// 만기까지 남은 일수 (없으면 null)
export function daysUntil(date: string | null): number | null {
  if (!date) return null;
  const diff = new Date(`${date}T00:00:00`).getTime() - Date.now();
  return Math.ceil(diff / (24 * 60 * 60 * 1000));
}

// 로컬(KST) 날짜 YYYY-MM-DD — toISOString 은 UTC 라 오전 9시 전에는 하루 전 날짜가 된다
export function localDate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// 현재 월 YYYY-MM
export function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// 한국 시간(KST) 기준 이번 달 YYYY-MM — 서버 날짜 기준과 맞춰야 하는 곳(기기 시간대가 달라도)
export function kstMonth(at: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit' }).format(at);
}

// 'YYYY-MM' 에서 n 달 옮긴 달 (n 이 음수면 앞으로)
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  // 연도를 네 자리로 — 문자열로 달을 비교하므로 999-12 가 1000-01 보다 커지지 않게
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

// '2026-11' → '2026년 11월'
export function monthLabel(month: string): string {
  const [y, m] = month.split('-');
  return `${y}년 ${Number(m)}월`;
}

// 달 선택 목록 — 지출이 있는 달 + 지난달 + 지금 고른 달을 최근 순으로 연도별로 묶는다. 지난달은 「(지난달)」 을 붙인다
export function monthGroups(
  months: string[],
  last: string,
  picked: string,
): { label: string; options: { value: string; label: string; display: string }[] }[] {
  const all = [...new Set([last, picked, ...months])].sort().reverse();
  const groups: { label: string; options: { value: string; label: string; display: string }[] }[] = [];
  for (const m of all) {
    const [y, mm] = m.split('-');
    const label = `${y}년`;
    if (groups[groups.length - 1]?.label !== label) groups.push({ label, options: [] });
    const tag = m === last ? ' (지난달)' : '';
    groups[groups.length - 1].options.push({
      value: m,
      label: `${Number(mm)}월${tag}`,
      display: `${monthLabel(m)}${tag}`,
    });
  }
  return groups;
}
