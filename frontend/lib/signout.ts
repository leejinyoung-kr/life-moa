/**
 * 로그인 경계 정리 — 로그아웃 · 계정 삭제 뒤 이 브라우저에 남은 이전 계정 흔적을 지운다.
 * 같은 탭에서 다른 계정으로 로그인해도 이전 계정의 쿼리 캐시 · 최근 검색어 · 잠금 해제 상태가 보이지 않게 한다.
 */

// 통합 검색 최근 검색어 저장 키 (GlobalSearch 와 같이 쓴다)
export const RECENT_SEARCH_KEY = 'll_recent_search';

// 최근 검색어를 지우고 로그인 화면을 새로 불러온다 — router.push 와 달리 전체를 새로 불러 쿼리 캐시 · 메모리 상태를 버린다
export function leaveToLogin(): void {
  try {
    localStorage.removeItem(RECENT_SEARCH_KEY);
  } catch {
    // 저장소를 못 쓰면 지울 것도 없다
  }
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- 일부러 전체를 새로 불러 이전 계정 상태를 버린다
  window.location.href = '/login';
}
