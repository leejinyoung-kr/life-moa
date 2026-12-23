import { csv, defineEnv, z } from '@leejinyoung-kr/core-config';

// .env.example 의 예시 기본값 — 그대로 운영에 올라가는 것을 막는다
const PLACEHOLDERS = new Set([
  'your_super_secret_jwt_key_change_this',
  'your_refresh_jwt_secret_change_this',
  'your_vault_jwt_secret_change_this',
  'change_this_to_a_long_random_secret',
  'change_this_to_openssl_rand_hex_32_output',
]);

// 서명·암호화 키 — 32자 이상 + 예시 기본값 거부
const secret = () =>
  z
    .string()
    .min(32)
    .refine(
      (v) => !PLACEHOLDERS.has(v),
      '예시 기본값 그대로임 — 고유 랜덤값으로 교체 필요',
    );

// 암호화 키 한 쌍 "<키ID>:<시크릿>" — 키ID 는 암호문 머리에 기록된다(영문 소문자·숫자, 예: k2609)
const cryptoKey = z
  .string()
  .regex(
    /^[a-z0-9]{1,16}:/,
    '<키ID>:<시크릿> 형식이어야 함 (키ID 는 영문 소문자·숫자 16자 이내)',
  )
  .transform((pair) => {
    const at = pair.indexOf(':');
    return { id: pair.slice(0, at), secret: pair.slice(at + 1) };
  })
  .pipe(z.object({ id: z.string(), secret: secret() }));

// 서버가 읽는 환경변수 전체 목록. 코드는 process.env 대신 여기서 export 한 env 만 읽는다(env.spec.ts 가 강제).
// 키를 추가·삭제하면 .env.example 도 같이 고친다(역시 env.spec.ts 가 강제).
export const envShape = {
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(8000),
  FRONTEND_URL: z.url(),
  CORS_ORIGINS: csv(z.url()).default(['http://localhost:3000']),
  // 리버스 프록시 신뢰 홉 수(숫자) 또는 'true'/CIDR — 미설정이면 비활성
  TRUST_PROXY: z.string().optional(),
  // 이 이미지를 빌드한 커밋 — 배포가 Docker 빌드 인자로 넣는다(/_meta 에 표시). 로컬 빌드에서는 비어 있다
  GIT_COMMIT: z.string().optional(),

  DATABASE_URL: z.url({ protocol: /^(mysql|mariadb)$/ }),
  // DB 백업 저장 경로 — 미설정이면 <cwd>/backups
  BACKUP_DIR: z.string().optional(),

  // 용도별 JWT 시크릿(access·refresh·vault) — 서로 달라야 한다(아래 distinct)
  JWT_SECRET: secret(),
  JWT_REFRESH_SECRET: secret(),
  JWT_VAULT_SECRET: secret(),
  // 보관함 암호화 키 목록(AES-256-GCM) — 계정 비밀번호 등. 첫 번째 키로 암호화, 나머지는 복호화만.
  // 교체: 새 키를 맨 앞에 추가 → 배포(부팅 시 자동 재암호화) → 이전 키 제거 → 배포
  CRYPTO_KEYS: csv(cryptoKey),
  // 이전 포맷(v1) 암호문 복호화 전용 — 재암호화가 끝나면 비운다(남은 v1 이 있으면 배포 전 점검·부팅이 막는다)
  CREDENTIAL_SECRET: secret().optional(),

  GOOGLE_CLIENT_ID: z.string(),
  GOOGLE_CLIENT_SECRET: z.string(),
  GOOGLE_CALLBACK_URL: z.url(),
  // 로그인 허용 이메일 — 비면 부팅 실패. 빈 리스트가 "전체 허용"으로 조용히 바뀌는 것을 막는다
  ALLOWED_EMAILS: csv(z.email().toLowerCase()),

  // 파일 보관함 (Backblaze B2, S3 호환) — 공백뿐인 값은 StorageService 가 부팅에서 거부하므로 배포 전 점검에서도 막는다
  B2_KEY_ID: z.string().trim().min(1),
  B2_APPLICATION_KEY: z.string().trim().min(1),
  B2_BUCKET_NAME: z.string().trim().min(1),
  B2_BUCKET_REGION: z.string().trim().min(1),
  B2_ENDPOINT: z.url(),

  // 공휴일 API — 미설정이면 캘린더 공휴일 표시만 꺼진다
  HOLIDAY_API_KEY: z.string().optional(),

  // 웹 푸시 — 키 쌍이 없으면 푸시만 꺼진다(앱 내 알림은 정상)
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:admin@life-moa.local'),

  // SMTP 메일 — HOST·USER·PASS 가 없으면 메일 발송만 꺼진다
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),

  // 데모 인스턴스 — 'true' 일 때만 데모 로그인 라우트를 등록하고 다른 방문자를 방해하는 동작을 막는다.
  // z.coerce.boolean 은 'false' 도 true 로 바꾸므로 문자열로 받아 정확히 'true' 만 켠다
  DEMO_MODE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  // 사용자별 파일 저장 한도(MB) — 미설정이면 한도 없음
  STORAGE_QUOTA_MB: z.coerce.number().int().positive().optional(),

  // 주식모아 내부 API — 순자산 「투자」 한 줄을 하루 한 번 받는다. 둘 다 비우면 받지 않는다(로컬 · 데모) (ADR 0011)
  STOCKMOA_INTERNAL_URL: z.url().optional(),
  // 주식모아 backend/.env 의 INTERNAL_API_TOKEN 과 같은 값
  STOCKMOA_INTERNAL_TOKEN: secret().optional(),

  // 외부 일정 받아 오기 — 다른 앱이 내놓는 일정 목록을 10분마다 받아 이 사용자의 캘린더에 맞춘다(받아 온 일정은 여기서 고칠 수 없다).
  // 셋 다 비우면 받지 않는다(로컬 · 데모) (ADR 0012)
  EXTERNAL_CALENDAR_URL: z.url().optional(),
  // 목록을 내놓는 쪽에 맞춰 둔 32자 이상 값 (Authorization: Bearer)
  EXTERNAL_CALENDAR_TOKEN: secret().optional(),
  // 받아 온 일정을 넣을 사용자 — ALLOWED_EMAILS 중 하나. 로컬 dev-login 사용자(dev@local)도 받게 z.email 보다 느슨하게
  EXTERNAL_CALENDAR_EMAIL: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[^@\s]+@[^@\s]+$/)
    .optional(),
};

export const envOptions = {
  // 단위 테스트(jest 는 NODE_ENV=test)는 로컬 .env 에 흔들리지 않게 test/setup-env.ts 의 고정값만 쓴다
  envFile: process.env.NODE_ENV === 'test' ? false : '.env',
  distinct: [['JWT_SECRET', 'JWT_REFRESH_SECRET', 'JWT_VAULT_SECRET']],
  // 일부만 있으면 해당 기능이 조용히 꺼진다 — 부팅에서 드러낸다
  allOrNone: [
    ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'],
    ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY'],
    ['STOCKMOA_INTERNAL_URL', 'STOCKMOA_INTERNAL_TOKEN'],
    [
      'EXTERNAL_CALENDAR_URL',
      'EXTERNAL_CALENDAR_TOKEN',
      'EXTERNAL_CALENDAR_EMAIL',
    ],
  ],
} satisfies Parameters<typeof defineEnv<typeof envShape>>[1];

// 이 파일을 import 하는 순간 .env 로드 + 검증이 끝난다 — main.ts 의 import 순서에 기대지 않는다.
// 틀린 키가 있으면 전부 모아 출력하고 부팅을 멈춘다
export const env = defineEnv(envShape, envOptions);
