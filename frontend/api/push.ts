// push — 서버와 주고받는 모양 · 호출 함수

import { api } from '@/lib/api';
import { paths } from './paths';

export interface PublicKeyRes {
  enabled: boolean;
  publicKey: string | null;
}

// 웹 푸시 공개키
export function getPushPublicKey() {
  return api.get<PublicKeyRes>(paths.push.publicKey);
}

// 이 브라우저 구독 등록
export function subscribePush(subscription: PushSubscriptionJSON) {
  return api.post(paths.push.subscribe, subscription);
}

// 이 브라우저 구독 해제
export function unsubscribePush(endpoint: string) {
  return api.post(paths.push.unsubscribe, { endpoint });
}

// 시험 알림 보내기
export function requestTestPush() {
  return api.post<{ enabled: boolean; subscriptions: number }>(paths.push.test, {});
}
