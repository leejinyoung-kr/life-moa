// security — 서버와 주고받는 모양 · 호출 함수

import { api } from '@/lib/api';
import { paths, withQuery } from './paths';

export type SessionDeviceType = 'desktop' | 'mobile' | 'unknown';

export type SessionStatus = 'active' | 'unverified';

export interface LoginSession {
  id: number;
  device: string;
  deviceType: SessionDeviceType;
  location: string;
  isCurrent: boolean;
  status: SessionStatus;
  lastActiveAt: string; // ISO
}

// 접근 감사 로그 동작 (백엔드 enum AccessAction 과 같다)
export type AccessAction =
  | 'cred_reveal'
  | 'cred_totp'
  | 'cred_backup'
  | 'backup_codes_generate'
  | 'vault_unlock'
  | 'vault_disable'
  | 'session_revoke'
  | 'data_export'
  | 'refresh_grace'
  | 'refresh_reuse';

export interface AccessLogEntry {
  id: number;
  action: AccessAction;
  targetType: string;
  targetId: number;
  targetName: string;
  ip: string | null;
  userAgent: string | null;
  at: string; // ISO
}

export interface VaultStatus {
  enabled: boolean;
  timeoutMin: number;
}

// 로그인 세션 목록
export function getSessions() {
  return api.get<LoginSession[]>(paths.security.sessions);
}

// 최근 접근 기록
export function getAccessLogs(limit: number) {
  return api.get<AccessLogEntry[]>(withQuery(paths.security.accessLogs, { limit }));
}

// 세션 하나 끊기
export function revokeSession(id: number) {
  return api.post(paths.security.revokeSession(id), {});
}

// 지금 세션 말고 모두 끊기
export function revokeAllSessions() {
  return api.post(paths.security.revokeAllSessions, {});
}

// 잠금 상태
export function getVaultStatus() {
  return api.get<VaultStatus>(paths.security.vault);
}

// 잠금 비밀번호 설정
export function setupVault(password: string, timeoutMin: number) {
  return api.post(paths.security.vaultSetup, { password, timeoutMin });
}

// 잠금 끄기
export function disableVault(password: string) {
  return api.post(paths.security.vaultDisable, { password });
}

// 잠금 풀기 — 잠금 해제 토큰
export function unlockVault(password: string) {
  return api.post<{ token: string; expiresIn: number }>(paths.security.vaultUnlock, { password });
}
