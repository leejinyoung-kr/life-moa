// auth — 로그인 · 로그아웃 · 회원 탈퇴 호출

import { api, apiLogout, LOGIN_API_BASE, loginPost } from '@/lib/api';
import { paths } from './paths';

// 세션 도우미 — 화면이 lib/api 를 직접 import 하지 않게 여기서 내보낸다
export { ensureSession, setAccessToken } from '@/lib/api';

// 로그인 성공 응답 — access 토큰 (refresh 는 쿠키로 온다)
export interface LoginResult {
  token?: string;
}

// 브라우저를 통째로 보내는 로그인 링크 — 구글 · 로컬 개발 로그인
export const loginLinks = {
  google: LOGIN_API_BASE + paths.auth.google,
  devLogin: LOGIN_API_BASE + paths.auth.devLogin,
};

// 이메일 인증코드 보내기 — 등록 여부와 상관없이 같은 응답
export function requestEmailCode(email: string) {
  return loginPost<unknown>(paths.auth.emailRequest, { email }, '요청에 실패했습니다.');
}

// 이메일 인증코드 확인 — 맞으면 access 토큰
export function verifyEmailCode(email: string, code: string) {
  return loginPost<LoginResult>(paths.auth.emailVerify, { email, code }, '인증에 실패했습니다.');
}

// 데모 사용자로 들어가기 — access 토큰
export function demoLogin() {
  return loginPost<LoginResult>(paths.auth.demo, undefined, '데모에 들어가지 못했습니다.');
}

// 로그아웃 — 서버 refresh 쿠키와 메모리 토큰을 지운다
export function logout() {
  return apiLogout();
}

// 회원 탈퇴 — 내 데이터를 모두 지운다
export function deleteAccount() {
  return api.del(paths.auth.me);
}
