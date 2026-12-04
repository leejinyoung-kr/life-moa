// 접근 토큰 발급자 · 대상 — 데모는 운영과 다른 값을 써서, 키를 실수로 같이 써도 데모 토큰이 운영에서 통과하지 않는다
describe('JWT 발급자 · 대상', () => {
  const load = (demo: boolean) => {
    let mod!: typeof import('./jwt.constants');
    jest.isolateModules(() => {
      jest.doMock('../config/env', () => ({ env: { DEMO_MODE: demo } }));
      mod =
        jest.requireActual<typeof import('./jwt.constants')>('./jwt.constants');
    });
    return mod;
  };
  afterEach(() => jest.dontMock('../config/env'));

  it('운영은 life-moa', () => {
    const c = load(false);
    expect([c.JWT_ISSUER, c.JWT_AUDIENCE]).toEqual(['life-moa', 'life-moa']);
  });

  // 예전에는 데모도 같은 iss · aud 라, 데모에 운영 JWT_SECRET 을 복사하면 데모 토큰이 운영 사용자로 통과했다
  it('데모는 운영과 다르다', () => {
    const c = load(true);
    expect(c.JWT_ISSUER).not.toBe('life-moa');
    expect(c.JWT_AUDIENCE).not.toBe('life-moa');
  });
});
