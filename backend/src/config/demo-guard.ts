// 데모 설정 점검 — 공개 데모가 운영 자원에 닿지 않게 한다. 배포 전 점검(check-env)과 부팅(main.ts)에서 부른다.
// 운영 backend/.env 를 복사해 데모를 만들 때 바꾸지 않은 값을 잡는다 (런북 demo-operations)
export interface DemoEnv {
  DEMO_MODE: boolean;
  DATABASE_URL: string;
  B2_BUCKET_NAME: string;
  STOCKMOA_INTERNAL_URL?: string;
  EXTERNAL_CALENDAR_URL?: string;
}

// 데모 전용 이름의 끝 — DB · 사용자 lifemoa_demo, B2 버킷 life-moa-demo
const DEMO_DB_SUFFIX = '_demo';
const DEMO_BUCKET_SUFFIX = '-demo';

// 데모 모드인데 운영 자원을 가리키는 설정 목록(문제 없으면 빈 배열). 운영 모드는 보지 않는다
export function demoEnvProblems(e: DemoEnv): string[] {
  if (!e.DEMO_MODE) return [];
  const problems: string[] = [];
  const dbName = (() => {
    try {
      return decodeURIComponent(new URL(e.DATABASE_URL).pathname.slice(1));
    } catch {
      return '';
    }
  })();
  if (!dbName.endsWith(DEMO_DB_SUFFIX))
    problems.push(`DATABASE_URL 이 데모 DB(*${DEMO_DB_SUFFIX})가 아닙니다.`);
  if (!e.B2_BUCKET_NAME.endsWith(DEMO_BUCKET_SUFFIX))
    problems.push(
      `B2_BUCKET_NAME 이 데모 버킷(*${DEMO_BUCKET_SUFFIX})이 아닙니다.`,
    );
  if (e.STOCKMOA_INTERNAL_URL)
    problems.push(
      '데모에서는 주식모아 연동(STOCKMOA_INTERNAL_*)을 비워야 합니다 (ADR 0011).',
    );
  if (e.EXTERNAL_CALENDAR_URL)
    problems.push(
      '데모에서는 외부 일정 받아 오기(EXTERNAL_CALENDAR_*)를 비워야 합니다 (ADR 0012).',
    );
  return problems;
}

// 문제가 있으면 목록을 담아 던진다 — 값은 넣지 않는다
export function assertDemoEnv(e: DemoEnv): void {
  const problems = demoEnvProblems(e);
  if (problems.length)
    throw new Error(`데모 설정 오류:\n- ${problems.join('\n- ')}`);
}
