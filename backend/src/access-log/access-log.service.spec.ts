import { env } from '../config/env';
import { DEMO_HIDDEN_IP } from '../common/demo';
import { AccessLogService } from './access-log.service';

// env 는 얼어 있어 바꿀 수 없다 — 데모 분기를 시험하려고 바꿀 수 있는 사본으로 바꿔 끼운다
jest.mock('../config/env', () => ({
  env: { ...jest.requireActual('../config/env').env },
}));

describe('AccessLogService', () => {
  afterEach(() => ((env as { DEMO_MODE: boolean }).DEMO_MODE = false));

  // 데모는 방문자 모두가 한 계정을 같이 써 열람 기록의 IP 가 다른 방문자에게 보였다
  it('데모에서는 IP 를 저장하지 않는다', async () => {
    (env as { DEMO_MODE: boolean }).DEMO_MODE = true;
    const create = jest.fn();
    const svc = new AccessLogService({ accessLog: { create } } as any);
    await svc.log(
      1,
      'cred_reveal',
      { type: 'credential', id: 1, name: 'x' },
      { ip: '203.0.113.7', userAgent: 'u' },
    );
    expect(create.mock.calls[0][0].data.ip).toBe(DEMO_HIDDEN_IP);
  });

  // 갱신 재사용 기록은 @Client() 를 거치지 않은 원본 User-Agent 를 받는다 — 열 한도(300)를 넘으면 DB 가 거부해 보안 사건이 안 남았다
  it('IP · User-Agent 를 열 한도에 맞춰 자른다', async () => {
    const create = jest.fn();
    const svc = new AccessLogService({ accessLog: { create } } as any);
    await svc.log(
      1,
      'refresh_reuse',
      { type: 'security', id: 1, name: 'x' },
      { ip: '1'.repeat(100), userAgent: 'u'.repeat(1000) },
    );
    const data = create.mock.calls[0][0].data;
    expect(data.ip).toHaveLength(60);
    expect(data.user_agent).toHaveLength(300);
  });
});
