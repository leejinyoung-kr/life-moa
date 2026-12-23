import { demoEnvProblems } from './demo-guard';

// 데모 설정 점검 — 운영 설정을 복사해 데모를 띄울 때 운영 DB · 버킷 · 주식모아 연동이 남으면 배포 전에 막는다
describe('demoEnvProblems', () => {
  const demo = {
    DEMO_MODE: true,
    DATABASE_URL:
      'mysql://lifemoa_demo:pw@mariadb:3306/lifemoa_demo?timezone=+09:00',
    B2_BUCKET_NAME: 'life-moa-demo',
    STOCKMOA_INTERNAL_URL: undefined as string | undefined,
  };

  it('데모 전용 DB · 버킷이고 주식모아 연동이 없으면 문제 없음', () => {
    expect(demoEnvProblems(demo)).toEqual([]);
  });

  it('운영은 점검하지 않는다', () => {
    expect(
      demoEnvProblems({
        ...demo,
        DEMO_MODE: false,
        DATABASE_URL: 'mysql://lifemoa:pw@mariadb:3306/lifemoa',
        B2_BUCKET_NAME: 'life-moa',
        STOCKMOA_INTERNAL_URL: 'http://stockmoa-backend:8040',
      }),
    ).toEqual([]);
  });

  it('데모가 운영 DB · 운영 버킷 · 주식모아 연동을 쓰면 셋 다 알린다', () => {
    const problems = demoEnvProblems({
      ...demo,
      DATABASE_URL: 'mysql://lifemoa:pw@mariadb:3306/lifemoa',
      B2_BUCKET_NAME: 'life-moa',
      STOCKMOA_INTERNAL_URL: 'http://stockmoa-backend:8040',
    });
    expect(problems).toHaveLength(3);
  });

  it('데모가 외부 일정 받아 오기를 켜면 알린다', () => {
    expect(
      demoEnvProblems({ ...demo, EXTERNAL_CALENDAR_URL: 'http://feed.test/x' }),
    ).toEqual([expect.stringContaining('EXTERNAL_CALENDAR_')]);
  });
});
