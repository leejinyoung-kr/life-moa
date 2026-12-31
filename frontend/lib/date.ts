/**
 * 화면에 보이는 날짜 · 시각 — 모든 화면이 여기 것만 쓴다. 2026-11-28 19:51, 올해면 연도를 뺀다.
 * now 는 테스트에서 「올해」 를 고정하려고 받는다.
 */
import { localDate } from './finance';

const DOW = ['일', '월', '화', '수', '목', '금', '토'];

// YYYY-MM-DD → 올해면 'MM-DD', 아니면 그대로
export function shortDate(ymd: string, now = new Date()): string {
  return ymd.startsWith(`${now.getFullYear()}-`) ? ymd.slice(5) : ymd;
}

// YYYY-MM-DD → '11-28 (토)'
export function shortDateDow(ymd: string, now = new Date()): string {
  return `${shortDate(ymd, now)} (${DOW[new Date(`${ymd}T00:00:00`).getDay()]})`;
}

// 시각(ISO) → 날짜만 — 앞 10자를 자르면 UTC 날짜라 새벽 0~9시 것이 전날로 보인다
export function isoDate(iso: string, now = new Date()): string {
  return shortDate(localDate(new Date(iso)), now);
}

// 시각(ISO) → '11-28 19:51'. seconds 면 초까지
export function dateTime(iso: string, { seconds = false, now = new Date() } = {}): string {
  const d = new Date(iso);
  const time = [d.getHours(), d.getMinutes(), ...(seconds ? [d.getSeconds()] : [])];
  return `${isoDate(iso, now)} ${time.map((n) => String(n).padStart(2, '0')).join(':')}`;
}
