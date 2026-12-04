import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// 로그인 경계 — 갱신 뒤 다른 계정이면 재전송하지 않고, 401 갱신과 423 잠금 해제는 따로 한 번씩, 로그아웃은 실패를 알리고 잠금 해제 토큰도 버린다
const jwt = (sub: number) =>
  `h.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.s`;
const res = (status: number, body: unknown = null) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(body),
});

describe('apiFetch 로그인 경계', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('window', { location: { href: '' } });
    vi.stubGlobal('document', { cookie: 'll_has_session=1' });
  });
  afterEach(() => vi.unstubAllGlobals());

  // 다른 탭에서 계정을 바꾸면 갱신 쿠키가 새 계정을 가리켜, 옛 화면의 쓰기가 새 계정에 들어갔다
  it('갱신한 토큰이 다른 계정이면 원래 요청을 다시 보내지 않는다', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(res(401))
      .mockResolvedValueOnce(res(200, { token: jwt(2) }));
    vi.stubGlobal('fetch', fetchFn);
    const api = await import('../../lib/api');
    api.setAccessToken(jwt(1));

    await expect(api.api.post('/transactions', { a: 1 })).rejects.toThrow();
    expect(fetchFn).toHaveBeenCalledTimes(2); // 원래 요청 + 갱신, 재전송 없음
  });

  // 옛 계정으로 보낸 요청 둘 중 하나가 먼저 갱신해 새 계정 토큰이 들어오면, 늦게 온 401 이 새 계정을 「갱신 전」 으로 읽어 재전송했다
  it('늦게 온 401 도 보낸 토큰의 계정과 비교한다', async () => {
    let releaseB!: (v: unknown) => void;
    const lateB = new Promise((r) => (releaseB = r));
    let bCalls = 0;
    // 갱신 쿠키는 이미 새 계정(2)을 가리킨다
    const fetchFn = vi.fn((url: string) => {
      if (url.endsWith('/auth/refresh'))
        return Promise.resolve(res(200, { token: jwt(2) }));
      if (url.endsWith('/a')) return Promise.resolve(res(401));
      return bCalls++ === 0 ? lateB : Promise.resolve(res(200, { ok: true }));
    });
    vi.stubGlobal('fetch', fetchFn);
    const api = await import('../../lib/api');
    api.setAccessToken(jwt(1));

    const a = api.api.post('/a', {});
    const b = api.api.post('/b', {});
    await expect(a).rejects.toThrow();
    releaseB(res(401));
    await expect(b).rejects.toThrow();
    // A · B · 갱신 뿐 — B 를 새 계정으로 다시 보내지 않는다
    expect(fetchFn.mock.calls.filter((c) => String(c[0]).endsWith('/b'))).toHaveLength(1);
  });

  it('같은 계정이면 갱신 뒤 다시 보낸다', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(res(401))
      .mockResolvedValueOnce(res(200, { token: jwt(1) }))
      .mockResolvedValueOnce(res(200, { ok: true }));
    vi.stubGlobal('fetch', fetchFn);
    const api = await import('../../lib/api');
    api.setAccessToken(jwt(1));

    await expect(api.api.get('/x')).resolves.toEqual({ ok: true });
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  // 예전에는 401 갱신과 423 잠금 해제가 같은 retried 를 써서, 갱신 뒤 423 이면 잠금 해제 창이 뜨지 않았다
  it('갱신 뒤 보관함이 잠겨 있으면 잠금 해제를 묻고 다시 보낸다', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(res(401))
      .mockResolvedValueOnce(res(200, { token: jwt(1) }))
      .mockResolvedValueOnce(res(423, { message: '잠김' }))
      .mockResolvedValueOnce(res(200, { secret: 's' }));
    vi.stubGlobal('fetch', fetchFn);
    const api = await import('../../lib/api');
    const vault = await import('../../lib/vault');
    api.setAccessToken(jwt(1));
    const unlock = vi.fn(async () => true);
    vault.registerVaultUnlock(unlock);

    await expect(api.api.get('/credentials/1/reveal')).resolves.toEqual({
      secret: 's',
    });
    expect(unlock).toHaveBeenCalledTimes(1);
  });
});

describe('apiLogout', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('window', { location: { href: '' } });
    vi.stubGlobal('document', { cookie: '' });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('로그아웃하면 잠금 해제 토큰도 버린다', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res(204)));
    const api = await import('../../lib/api');
    const vault = await import('../../lib/vault');
    vault.setVaultToken('v', 600);

    await api.apiLogout();

    expect(vault.getVaultToken()).toBeNull();
  });

  // 서버가 갱신 쿠키를 못 지웠는데 성공처럼 넘어가면, 로그인 화면이 남은 쿠키로 다시 들어가 버린다
  it('서버 로그아웃이 실패하면 던진다', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res(500)));
    const api = await import('../../lib/api');
    await expect(api.apiLogout()).rejects.toThrow();
  });
});
