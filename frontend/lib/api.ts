/**
 * 백엔드 API fetch 래퍼.
 * access 토큰은 XSS 위험을 줄이기 위해 localStorage 가 아닌 메모리(모듈 변수)에만 보관한다.
 * access 만료(401) 시 httpOnly refresh 쿠키로 /auth/refresh 를 1회 시도해 토큰을 갱신하고 재요청한다.
 * 갱신도 실패하면 토큰 제거 후 로그인 페이지로 보낸다.
 */

import { API_PREFIX, paths } from '@/api/paths';
import { clearVaultToken, getVaultToken, requestVaultUnlock } from './vault';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000' + API_PREFIX;
// 로그인 화면이 여는 백엔드 주소 — 브라우저를 통째로 보내는 로그인 링크 · 로그인 전 요청이 쓴다
export const LOGIN_API_BASE = (process.env.NEXT_PUBLIC_BACKEND_URL ?? 'http://localhost:8000') + API_PREFIX;

// 메모리에 보관 중인 access 토큰 (새로고침 시 사라짐 — ensureSession 으로 복구)
let accessToken: string | null = null;

// access 토큰 반환
function getToken(): string | null {
  return accessToken;
}

// access 토큰 갱신/제거 — 로그인 콜백, 로그아웃, refresh 성공 시 호출
export function setAccessToken(token: string | null): void {
  accessToken = token;
}

// access 토큰(JWT)의 주인(sub) — 서명은 서버가 확인하고, 여기선 갱신 전후 같은 계정인지만 본다
function tokenSubject(token: string | null): string | null {
  const part = token?.split('.')[1];
  if (!part) return null;
  try {
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    const sub = (JSON.parse(json) as { sub?: unknown }).sub;
    return sub == null ? null : String(sub);
  } catch {
    return null;
  }
}

// 이 화면이 다른 계정으로 바뀐 것을 알아 새로 불러오는 중인지 — 그 사이 나가는 요청은 보내지 않는다
let accountSwitched = false;

// 401 갱신 · 423 잠금 해제를 이미 한 번 했는지 — 둘은 따로 센다(갱신 뒤 잠겨 있으면 잠금 해제는 아직 해야 한다)
interface Retried {
  auth?: boolean;
  vault?: boolean;
}

// 토큰 제거 후 로그인으로 이동
function toLogin(): void {
  setAccessToken(null);
  if (typeof window !== 'undefined') {
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- 일부러 전체를 새로 불러 메모리 상태 · 쿼리 캐시를 버린다
    window.location.href = '/login';
  }
}

// 동시 다발 401 에서 refresh 가 중복 호출되지 않도록 진행 중 Promise 를 공유
let refreshing: Promise<boolean> | null = null;

// refresh 요청 한 번 — 성공 시 메모리 토큰 갱신. 상태 코드를 같이 돌려 재시도를 판단하게 한다(네트워크 오류는 0)
async function refreshOnce(): Promise<{ ok: boolean; status: number }> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${paths.auth.refresh}`, { method: 'POST', credentials: 'include' });
  } catch {
    return { ok: false, status: 0 };
  }
  if (!res.ok) return { ok: false, status: res.status };
  const body = (await res.json().catch(() => null)) as { token?: string } | null;
  if (!body?.token) return { ok: false, status: res.status };
  setAccessToken(body.token);
  return { ok: true, status: res.status };
}

// refresh 쿠키(httpOnly) 존재 여부를 JS로 미리 알 수 있게 서버가 같이 심어주는 비민감 힌트 쿠키.
// 이게 없으면 refresh 쿠키도 없는 게 확실하므로, 불필요한 401 요청(콘솔 노이즈)을 보내지 않는다.
function hasSessionHint(): boolean {
  if (typeof document === 'undefined') return false;
  return document.cookie.split('; ').some((c) => c.startsWith('ll_has_session='));
}

// refresh 쿠키로 새 access 발급 시도 — 성공 시 메모리 토큰 갱신. 실패하면 잠깐 뒤 한 번만 다시 시도한다:
// - 401: 탭 여러 개가 같은 쿠키로 동시에 갱신해 진 탭 — 그 사이 이긴 탭의 새 쿠키가 브라우저에 들어온다
// - 네트워크 오류 · 5xx: 서버는 회전했는데 응답이 끊겼을 수 있다 — 서버가 회전 직후 15초 동안 옛 쿠키를 받아 준다(ADR 0001)
function tryRefresh(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  refreshing ??= refreshOnce()
    .then(async (first) => {
      if (first.ok) return true;
      const lostResponse = first.status === 0 || first.status >= 500;
      if ((first.status !== 401 && !lostResponse) || !hasSessionHint()) return false;
      await new Promise((r) => setTimeout(r, lostResponse ? 1000 : 500));
      return (await refreshOnce()).ok;
    })
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

// 갱신 뒤 다시 보내도 되는지 — 다른 탭에서 계정을 바꿔 갱신 쿠키가 다른 계정이면, 옛 화면의 요청을 새 계정으로 보내지 않는다.
// 비교 기준은 그 요청이 실제로 보낸 토큰이다(늦게 온 401 이 다른 요청의 갱신으로 이미 바뀐 토큰을 읽지 않게).
// 계정이 바뀌었으면 새 토큰을 옛 화면에 두지 않고, 화면 전체를 새로 불러 옛 계정의 캐시 · 상태를 버린다
async function refreshForSameAccount(sentToken: string | null): Promise<boolean> {
  if (accountSwitched) throw new Error('다른 계정으로 로그인되어 화면을 새로 불러옵니다.');
  const before = tokenSubject(sentToken);
  if (!(await tryRefresh())) return false;
  const after = tokenSubject(getToken());
  if (before && after && before !== after) {
    accountSwitched = true;
    setAccessToken(null);
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- 일부러 전체를 새로 불러 이전 계정 캐시를 버린다
    if (typeof window !== 'undefined') window.location.href = '/dashboard';
    throw new Error('다른 계정으로 로그인되어 화면을 새로 불러옵니다.');
  }
  return true;
}

// 새로고침/최초 진입 시 세션 복구 — httpOnly refresh 쿠키로 access 재발급 시도
export async function ensureSession(): Promise<boolean> {
  if (accessToken) return true;
  if (!hasSessionHint()) return false;
  return tryRefresh();
}

// 서버에 닿지 못하면 브라우저의 영어 문구(Failed to fetch) 대신 한글 이유를 던지는 fetch
async function request(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new Error('서버에 연결하지 못했습니다. 잠시 뒤 다시 시도하세요.');
  }
}

// 인증 헤더를 붙여 요청하고 JSON 을 반환. 401 이면 refresh 후 1회(같은 계정일 때만), 423 이면 잠금 해제 후 1회 재시도. 실패 시 메시지로 throw
export async function apiFetch<T>(path: string, options: RequestInit = {}, retried: Retried = {}): Promise<T> {
  const token = getToken();
  const vault = getVaultToken();
  const res = await request(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(vault ? { 'x-vault-token': vault } : {}),
      ...options.headers,
    },
  });

  // access 만료/누락 → refresh 1회 시도 후 재요청, 그래도 실패면 로그인으로
  if (res.status === 401) {
    if (!retried.auth && (await refreshForSameAccount(token))) {
      return apiFetch<T>(path, options, { ...retried, auth: true });
    }
    toLogin();
    throw new Error('인증이 필요합니다.');
  }

  // 423 보관함 잠김 → 잠금해제 모달 1회 시도 후 재요청
  if (res.status === 423) {
    if (!retried.vault && (await requestVaultUnlock())) {
      return apiFetch<T>(path, options, { ...retried, vault: true });
    }
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? '보관함이 잠겨 있습니다.');
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? `요청 실패 (${res.status})`);
  }

  // 204 No Content 대비
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// multipart 파일 업로드. FormData 사용 시 Content-Type 을 직접 지정하지 않아야 boundary 가 자동 설정됨
export async function apiUpload<T>(path: string, file: File, field = 'file', retried = false): Promise<T> {
  const token = getToken();
  const form = new FormData();
  form.append(field, file);
  const res = await request(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: form,
  });

  if (res.status === 401) {
    if (!retried && (await refreshForSameAccount(token))) return apiUpload<T>(path, file, field, true);
    toLogin();
    throw new Error('인증이 필요합니다.');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? `요청 실패 (${res.status})`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// 진행률 콜백이 필요한 업로드는 fetch가 진행률을 못 줘서 XMLHttpRequest로 구현.
// 인증/401 재시도 로직은 apiUpload와 동일하게 유지.
export function apiUploadProgress<T>(
  path: string,
  file: File,
  onProgress: (percent: number) => void,
  field = 'file',
  retried = false,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const token = getToken();
    const form = new FormData();
    form.append(field, file);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}${path}`);
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };

    xhr.onload = async () => {
      if (xhr.status === 401) {
        try {
          if (!retried && (await refreshForSameAccount(token))) {
            resolve(apiUploadProgress<T>(path, file, onProgress, field, true));
            return;
          }
        } catch (e) {
          reject(e as Error);
          return;
        }
        toLogin();
        reject(new Error('인증이 필요합니다.'));
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve(xhr.status === 204 ? (undefined as T) : (JSON.parse(xhr.responseText) as T));
        return;
      }
      const message = (() => {
        try {
          return (JSON.parse(xhr.responseText) as { message?: string }).message;
        } catch {
          return undefined;
        }
      })();
      reject(new Error(message ?? `요청 실패 (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('서버에 연결하지 못했습니다. 잠시 뒤 다시 시도하세요.'));
    xhr.send(form);
  });
}

// 응답 본문을 조각마다 받은 크기를 알리며 끝까지 읽어 Blob 으로 모은다
async function readWithProgress(
  body: ReadableStream<Uint8Array>,
  onProgress: (received: number) => void,
): Promise<Blob> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    onProgress(received);
  }
  return new Blob(chunks as BlobPart[]);
}

// 인증(+ 잠금해제 토큰)을 붙여 바이너리(blob)를 받아 파일 다운로드를 트리거한다. 401 은 refresh, 423 은 잠금해제 모달 후 1회 재시도.
// onProgress 를 주면 지금까지 받은 바이트 수를 알려 준다 (다 받은 뒤에야 저장되므로 큰 ZIP 은 진행률이 필요하다)
export async function apiDownload(
  path: string,
  filename: string,
  retried: Retried = {},
  onProgress?: (received: number) => void,
): Promise<void> {
  const token = getToken();
  const vault = getVaultToken();
  const res = await request(`${API_BASE}${path}`, {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(vault ? { 'x-vault-token': vault } : {}),
    },
  });

  if (res.status === 401) {
    if (!retried.auth && (await refreshForSameAccount(token)))
      return apiDownload(path, filename, { ...retried, auth: true }, onProgress);
    toLogin();
    throw new Error('인증이 필요합니다.');
  }
  if (res.status === 423) {
    if (!retried.vault && (await requestVaultUnlock()))
      return apiDownload(path, filename, { ...retried, vault: true }, onProgress);
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? '보관함이 잠겨 있습니다.');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? `요청 실패 (${res.status})`);
  }

  const blob = onProgress && res.body ? await readWithProgress(res.body, onProgress) : await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// 로그아웃 — 서버 refresh 쿠키 제거 + 메모리 access · 잠금 해제 토큰 제거.
// 서버가 쿠키를 못 지웠으면(네트워크 오류 · 오류 응답) 던진다 — 성공처럼 넘어가면 로그인 화면이 남은 쿠키로 다시 들어간다
export async function apiLogout(): Promise<void> {
  clearVaultToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${paths.auth.logout}`, { method: 'POST', credentials: 'include' });
  } catch {
    throw new Error('서버에 연결하지 못해 로그아웃하지 못했습니다.');
  }
  if (!res.ok) throw new Error(`로그아웃에 실패했습니다 (${res.status}).`);
  setAccessToken(null);
}

// 로그인 전 요청 — 토큰 없이, 서버가 주는 refresh 쿠키를 받게 credentials 포함. 오류 응답이면 서버 message(없으면 fallback)로 던지고, 본문이 없으면 null
export async function loginPost<T>(path: string, body: unknown, fallback: string): Promise<T | null> {
  const res = await request(`${LOGIN_API_BASE}${path}`, {
    method: 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!res.ok) throw new Error(data?.message ?? fallback);
  return data;
}

export const api = {
  get: <T>(path: string) => apiFetch<T>(path),
  upload: <T>(path: string, file: File, field?: string) => apiUpload<T>(path, file, field),
  download: (path: string, filename: string, onProgress?: (received: number) => void) =>
    apiDownload(path, filename, {}, onProgress),
  logout: () => apiLogout(),
  post: <T>(path: string, body: unknown) => apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) => apiFetch<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) => apiFetch<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  del: <T>(path: string, body?: unknown) =>
    apiFetch<T>(path, { method: 'DELETE', ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }),
};
