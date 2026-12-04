/**
 * 마스터 잠금(보관함 2차 잠금) 클라이언트 상태.
 * 잠금 해제 토큰은 메모리에만 보관(새로고침 시 재잠금) — reveal 류 요청에 x-vault-token 으로 첨부된다.
 * 423(VAULT_LOCKED) 응답 시 api 래퍼가 등록된 잠금해제 핸들러(모달)를 호출해 토큰을 갱신한다.
 */

let vaultToken: string | null = null;
let vaultExpiry = 0; // epoch ms

// 유효한 잠금해제 토큰 반환 (만료 시 null)
export function getVaultToken(): string | null {
  if (vaultToken && Date.now() < vaultExpiry) return vaultToken;
  vaultToken = null;
  return null;
}

// 잠금 해제 성공 시 토큰 저장 (만료 5초 전까지만 유효 처리)
export function setVaultToken(token: string, expiresInSec: number): void {
  vaultToken = token;
  vaultExpiry = Date.now() + expiresInSec * 1000 - 5000;
}

// 다시 잠길 때까지 남은 시간(ms) — 잠겨 있으면 0 (잠금 띠의 남은 시간 표시용)
export function getVaultRemainingMs(): number {
  return getVaultToken() ? Math.max(0, vaultExpiry - Date.now()) : 0;
}

// 토큰 폐기(수동 잠금)
export function clearVaultToken(): void {
  vaultToken = null;
  vaultExpiry = 0;
}

// 잠금해제 모달이 등록하는 핸들러 — 비번 입력 → 토큰 발급 성공 시 true
type UnlockFn = () => Promise<boolean>;
let unlockHandler: UnlockFn | null = null;

// 진행 중인 잠금 해제 — 동시에 423 을 받은 요청들(비밀번호 열람 + TOTP 등)이 창 하나의 결과를 같이 받는다
let pendingUnlock: Promise<boolean> | null = null;
// 진행 중인 잠금 해제를 실패로 끝내는 함수 — 창이 사라질 때 쓴다
let cancelPending: (() => void) | null = null;

// 핸들러 등록 · 해제 — 창이 바뀌거나 사라지면(페이지 이동) 기다리던 요청을 실패로 끝내, 다음 423 이 새 창을 띄우게 한다
export function registerVaultUnlock(fn: UnlockFn | null): void {
  unlockHandler = fn;
  cancelPending?.();
}

// api 래퍼가 423 시 호출 — 핸들러 없으면 즉시 실패, 이미 창이 떠 있으면 그 결과를 같이 기다린다
export function requestVaultUnlock(): Promise<boolean> {
  const handler = unlockHandler;
  if (!handler) return Promise.resolve(false);
  if (!pendingUnlock) {
    const p: Promise<boolean> = new Promise<boolean>((resolve) => {
      cancelPending = () => resolve(false);
      handler().then(resolve, () => resolve(false));
    }).finally(() => {
      if (pendingUnlock === p) {
        pendingUnlock = null;
        cancelPending = null;
      }
    });
    pendingUnlock = p;
  }
  return pendingUnlock;
}
