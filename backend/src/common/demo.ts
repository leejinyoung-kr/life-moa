import { ForbiddenException } from '@nestjs/common';
import { env } from '../config/env';

// 데모 인스턴스의 고정 사용자 — 방문자 모두가 이 계정 하나를 같이 쓴다(prisma/seed.ts 의 ensureUsers 와 같은 이메일)
export const DEMO_EMAIL = 'demo@life-moa.local';

// 데모 마스터 잠금 비밀번호 — 화면의 데모 띠에 보여 주고, 매일 초기화 때 다시 건다(비밀이 아니다)
export const DEMO_VAULT_PASSWORD = 'demo1234';

// 데모에서 IP 대신 저장하는 표시 — 세션 목록 · 열람 기록 · 새 기기 알림에 이 글자가 보인다
export const DEMO_HIDDEN_IP = 'IP 숨김(데모)';

// 저장할 방문자 IP — 데모는 방문자 모두가 한 계정을 같이 써 서로의 IP 가 보이므로 저장하지 않는다. 운영은 그대로
export function storableIp(ip: string | undefined): string | undefined {
  return env.DEMO_MODE ? DEMO_HIDDEN_IP : ip;
}

// 데모에서는 다른 방문자를 방해하는 동작(계정 삭제 · 마스터 잠금 변경 · 세션 로그아웃 등)을 막는다 — 운영에서는 아무 일도 하지 않는다
export function assertNotDemo(action: string): void {
  if (env.DEMO_MODE)
    throw new ForbiddenException(`데모에서는 ${action}할 수 없습니다.`);
}
