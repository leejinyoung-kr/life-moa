import { AccessLogService } from './access-log.service';

describe('AccessLogService', () => {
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
