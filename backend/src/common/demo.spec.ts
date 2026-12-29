import { ForbiddenException } from '@nestjs/common';

// 데모 가드 — DEMO_MODE 일 때만 막고, 운영(기본값)에서는 아무 일도 하지 않는다
describe('assertNotDemo', () => {
  afterEach(() => jest.resetModules());

  // env 를 바꿔 끼운 채로 demo 모듈을 새로 읽는다
  function load(demo: boolean) {
    jest.doMock('../config/env', () => ({ env: { DEMO_MODE: demo } }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('./demo') as typeof import('./demo');
  }

  it('DEMO_MODE 이면 403 으로 막는다', () => {
    const { assertNotDemo } = load(true);
    expect(() => assertNotDemo('계정을 삭제')).toThrow(ForbiddenException);
    expect(() => assertNotDemo('계정을 삭제')).toThrow(
      '데모에서는 계정을 삭제할 수 없습니다.',
    );
  });

  it('운영(DEMO_MODE 아님)에서는 통과한다', () => {
    const { assertNotDemo } = load(false);
    expect(() => assertNotDemo('계정을 삭제')).not.toThrow();
  });
});

// 방문자 IP — 데모는 방문자 모두가 한 계정을 같이 써 서로의 IP 가 보였다. 데모에서는 저장하지 않는다
describe('storableIp', () => {
  afterEach(() => jest.resetModules());

  // env 를 바꿔 끼운 채로 demo 모듈을 새로 읽는다
  function load(demo: boolean) {
    jest.doMock('../config/env', () => ({ env: { DEMO_MODE: demo } }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('./demo') as typeof import('./demo');
  }

  it('데모에서는 IP 대신 숨김 표시를 돌려준다', () => {
    const { storableIp, DEMO_HIDDEN_IP } = load(true);
    expect(storableIp('203.0.113.7')).toBe(DEMO_HIDDEN_IP);
    expect(storableIp(undefined)).toBe(DEMO_HIDDEN_IP);
  });

  it('운영에서는 IP 를 그대로 돌려준다', () => {
    const { storableIp } = load(false);
    expect(storableIp('203.0.113.7')).toBe('203.0.113.7');
    expect(storableIp(undefined)).toBeUndefined();
  });
});
