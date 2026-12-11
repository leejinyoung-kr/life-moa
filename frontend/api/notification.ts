// notification — 서버와 주고받는 모양 · 호출 함수

import { api } from '@/lib/api';
import type { Paginated } from './common';
import { paths, withQuery } from './paths';

export type NotiGroup = 'ledger' | 'system';

export type NotiTone = 'warning' | 'success' | 'info';

export interface Noti {
  id: number;
  group: NotiGroup;
  tone: NotiTone;
  title: string;
  desc: string;
  source: string;
  read: boolean;
  occurredAt: string; // ISO
}

// 알림 목록 한 쪽 — qs 는 화면이 만든 조회 조건
export function getNotifications(qs: string) {
  return api.get<Paginated<Noti>>(withQuery(paths.notifications.list, qs));
}

// 안 읽은 알림 수
export function getUnreadCount() {
  return api.get<{ count: number }>(paths.notifications.unreadCount);
}

// 읽음 표시
export function markNotificationRead(id: number) {
  return api.put(paths.notifications.read(id), {});
}

// 모두 읽음
export function markAllNotificationsRead() {
  return api.put(paths.notifications.readAll, {});
}

// 알림 여러 개 지우기
export function deleteNotifications(ids: number[]) {
  return api.del(paths.notifications.bulk, { ids });
}

// 알림 모두 지우기
export function deleteAllNotifications() {
  return api.del(paths.notifications.list);
}
