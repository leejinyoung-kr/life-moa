// credential — 서버와 주고받는 모양 · 호출 함수

import { api, apiDownload } from '@/lib/api';
import type { Paginated } from './common';
import { paths, withQuery } from './paths';

/**
 * 계정 보관함 공통 타입 · 유틸. 카테고리 목록은 코드 관리(credential_cat)에서 읽는다 — credentials/useCredentialCategories.
 * 백엔드 응답 DTO(/credentials)와 1:1 대응한다. 비밀번호/TOTP 원문은 reveal API 로만 받는다.
 */

export interface Credential {
  id: number;
  name: string;
  url: string | null;
  category: string;
  username: string;
  memo: string | null;
  has2fa: boolean;
  hasBackupCodes: boolean;
  backupCodesByApp: boolean; // 옛 「생성」 기능이 만든 난수 — 사이트 복구 코드가 아니다
  passwordChangedAt: string | null; // ISO
  updatedAt: string; // ISO
}

export interface CredentialSecret {
  password: string;
  totp: string | null;
}

export interface BackupCodes {
  codes: string[];
}

export interface TotpCode {
  code: string;
  period: number;
  remaining: number;
}

// 계정 목록 한 쪽 + 2단계 인증 없는 개수
export type CredentialPage = Paginated<Credential> & { no2fa: number };

// 계정 목록 — qs 는 화면이 만든 조회 조건
export function getCredentials(qs: string) {
  return api.get<CredentialPage>(withQuery(paths.credentials.list, qs));
}

// 계정 하나
export function getCredential(id: number) {
  return api.get<Credential>(paths.credentials.one(id));
}

// 비밀번호 보기
export function revealCredential(id: number) {
  return api.get<CredentialSecret>(paths.credentials.reveal(id));
}

// 지금 OTP 코드
export function getTotp(id: number) {
  return api.get<TotpCode>(paths.credentials.totp(id));
}

// 백업 코드 보기
export function getBackupCodes(id: number) {
  return api.get<BackupCodes>(paths.credentials.backupCodes(id));
}

// 백업 코드 저장 — 고친 계정을 돌려준다
export function saveBackupCodes(id: number, codes: string[]) {
  return api.put<Credential>(paths.credentials.backupCodes(id), { codes });
}

// 계정 추가
export function createCredential(body: object) {
  return api.post(paths.credentials.list, body);
}

// 계정 고치기
export function updateCredential(id: number, body: object) {
  return api.put(paths.credentials.one(id), body);
}

// 계정 지우기
export function deleteCredential(id: number) {
  return api.del(paths.credentials.one(id));
}

// 계정 여러 개 지우기
export function deleteCredentials(ids: number[]) {
  return api.del(paths.credentials.bulk, { ids });
}

// 가져오기 양식 내려받기
export function downloadCredentialTemplate() {
  return apiDownload(paths.credentials.template, '계정양식.xlsx');
}

// 엑셀 내려받기
export function exportCredentials() {
  return apiDownload(paths.credentials.export, '계정.xlsx');
}

// 엑셀 가져오기
export function importCredentials(file: File) {
  return api.upload<{ imported: number; failed: number }>(paths.credentials.import, file);
}
