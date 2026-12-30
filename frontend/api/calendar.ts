// calendar — 서버와 주고받는 모양 · 호출 함수

import { api } from '@/lib/api';
import { paths, withQuery } from './paths';

/**
 * 캘린더 공통 타입 · 유형 라벨/옵션 · 범례.
 * 백엔드 응답 DTO(/calendar)와 1:1 대응한다.
 */

export type EvType = 'pay' | 'due' | 'exp' | 'task' | 'holiday';

export type VirtSource = 'subscription' | 'saving' | 'holiday';

export type RecurFreq = 'none' | 'weekly' | 'monthly' | 'yearly';

export interface CalEvent {
  id: number;
  date: string; // YYYY-MM-DD — 반복 일정이면 이번 발생일
  type: EvType;
  title: string;
  memo: string | null;
  virtual: boolean; // true = 다른 테이블에서 연동된 가상 이벤트
  startDate?: string; // 실제 일정의 원래 날짜 (반복 일정이면 첫 회차) — 수정 폼 기준
  sourceType?: VirtSource; // 연동 원본 테이블
  recurFreq?: RecurFreq;
  recurUntil?: string | null;
  isLunar?: boolean;
  lunarMonth?: number | null;
  lunarDay?: number | null;
  lunarLeap?: boolean;
  notify?: boolean; // 당일 오전 9시 알림(푸시) — 직접 등록한 일정만
  periodStart?: string | null; // 기간 시작일 — 있으면 이 날부터 date(마감일)까지 이어진다
  done?: boolean; // 완료 — 받아 온 곳에서 끝낸 일정 (지우지 않고 흐리게)
  external?: boolean; // 다른 앱에서 받아 온 일정 — 여기서는 고치거나 지울 수 없다 (ADR 0012)
}

export interface UpcomingEvent extends CalEvent {
  daysUntil: number;
}

// 한 달 일정
export function getEvents(month: string | null) {
  return api.get<CalEvent[]>(withQuery(paths.calendar.list, { month }));
}

// 일정 추가
export function createEvent(body: object) {
  return api.post(paths.calendar.list, body);
}

// 일정 여러 개 추가
export function createEvents(body: object) {
  return api.post(paths.calendar.bulk, body);
}

// 일정 고치기
export function updateEvent(id: number, body: object) {
  return api.put(paths.calendar.one(id), body);
}

// 일정 지우기 — 반복 일정은 occurrenceDate 의 그 회차만
export function deleteEvent(id: number, occurrenceDate?: string) {
  return api.del(withQuery(paths.calendar.one(id), { occurrenceDate }));
}
