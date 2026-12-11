// settings — 서버와 주고받는 모양 · 호출 함수

import { api } from '@/lib/api';
import { paths } from './paths';

/**
 * 설정 공통 타입 · 선택지 라벨.
 * 백엔드 응답 DTO(GET /settings)와 1:1 대응한다.
 */

export interface SettingsUser {
  email: string;
  name: string;
  picture: string | null;
  google: boolean; // 구글 계정과 연결됐는지 (이메일 인증코드로만 만든 계정은 false)
}

export interface SettingsCategory {
  emoji: string;
  name: string;
}

export interface Settings {
  user: SettingsUser;
  displayName: string;
  notifUpload: boolean;
  notifMaturity: boolean;
  notifDeadline: boolean;
  notifPwRotation: boolean;
  showHolidays: boolean;
  sessionExpiry: string; // 7d|1d|12h|none
  pwAutoHide: string; // 10s|30s|1m|none
  categories: SettingsCategory[];
}

// 설정 조회
export function getSettings() {
  return api.get<Settings>(paths.settings);
}

// 설정 일부 저장 — 저장된 전체 설정을 돌려준다
export function updateSettings(partial: Record<string, unknown>) {
  return api.put<Settings>(paths.settings, partial);
}
