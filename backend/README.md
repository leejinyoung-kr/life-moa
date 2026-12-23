# 생활모아 — Backend

NestJS 기반 API 서버입니다.

## 실행

```bash
# 의존성 설치 (루트에서)
pnpm install

# 환경 변수 설정 (backend/ 에서 — 루트 .env.example 은 docker compose 전용이라 다릅니다)
cp .env.example .env

# Prisma 타입 생성
pnpm exec prisma generate

# DB 마이그레이션 (이미 있는 마이그레이션 적용. 새로 만들 때는 레포 CLAUDE.md 「명령」의 --create-only 순서)
pnpm exec prisma migrate deploy

# 개발 서버 (포트 8000)
pnpm start:dev
```

## 주요 명령어

```bash
pnpm start:dev   # watch 모드 실행
pnpm build       # 빌드
pnpm test        # 테스트
```

## 환경 변수

전체 목록과 설명은 [.env.example](.env.example), 검증 규칙은 [src/config/env.ts](src/config/env.ts) 에 있습니다. 부팅할 때 `@leejinyoung-kr/core-config` 로 검증하고, 틀린 키가 있으면 **전부** 출력한 뒤 부팅을 멈춥니다. 성공하면 시크릿을 가린 유효 설정을 부팅 로그(`[Config] 유효 설정`)에 남깁니다.

| 구분 | 키 | 규칙 |
| --- | --- | --- |
| 필수 | `FRONTEND_URL`, `DATABASE_URL`, `GOOGLE_*`, `B2_*` | 비면 부팅 실패 |
| 필수 | `ALLOWED_EMAILS` | 콤마 구분, 1개 이상. 목록 밖 계정은 로그인 거부 |
| 필수 | `JWT_SECRET`, `JWT_REFRESH_SECRET`, `JWT_VAULT_SECRET` | 32자 이상, 예시값 금지, 서로 달라야 함 (`openssl rand -hex 32`) |
| 필수 | `CRYPTO_KEYS` | 보관함 암호화 키 목록 `<키ID>:<시크릿>` 콤마 구분. 첫 번째로 암호화, 나머지는 복호화만. 키ID 영문 소문자·숫자, 시크릿 32자 이상 (`echo "k$(date +%y%m):$(openssl rand -hex 32)"`). 잃으면 보관함 복구 불가 — 서버 밖에도 보관 |
| 선택 | `CREDENTIAL_SECRET` | 이전 포맷(v1) 암호문 읽기 전용. 재암호화가 끝나면 비웁니다 |
| 선택 | `SMTP_HOST`·`SMTP_USER`·`SMTP_PASS` | 셋 다 비우면 메일 비활성. 일부만 있으면 부팅 실패 |
| 선택 | `VAPID_PUBLIC_KEY`·`VAPID_PRIVATE_KEY` | 둘 다 비우면 푸시 비활성. 하나만 있으면 부팅 실패 |
| 선택 | `STOCKMOA_INTERNAL_URL`·`STOCKMOA_INTERNAL_TOKEN` | 둘 다 비우면 투자 합계를 받지 않음. 하나만 있으면 부팅 실패 |
| 선택 | `EXTERNAL_CALENDAR_URL`·`EXTERNAL_CALENDAR_TOKEN`·`EXTERNAL_CALENDAR_EMAIL` | 셋 다 비우면 외부 일정을 받지 않음. 일부만 있으면 부팅 실패. 데모(`DEMO_MODE=true`)는 비워야 부팅 |
| 선택 | `DEMO_MODE`(false), `STORAGE_QUOTA_MB` | 데모 인스턴스에서만 `true` · 사용자별 파일 한도(MB), 비우면 한도 없음 |
| 선택 | `PORT`(8000), `CORS_ORIGINS`(localhost:3000), `TRUST_PROXY`, `BACKUP_DIR`, `HOLIDAY_API_KEY`, `SMTP_PORT`, `SMTP_FROM`, `VAPID_SUBJECT` | 괄호는 기본값 |

코드에서는 `process.env` 대신 `import { env } from '../config/env'` 로 읽습니다. 키를 추가·삭제하면 `env.ts` 와 `.env.example` 을 같이 고쳐야 합니다 — `src/config/env.spec.ts` 가 어긋나면 테스트를 실패시킵니다.

```bash
# 배포 전 점검과 같은 검증만 실행 (빌드 후)
node dist/config/check-env.js      # 환경변수 + 암호화 키 설정 (DB 안 봄)
node dist/crypto/crypto-check.js   # DB 의 암호문을 지금 키 설정으로 전부 복호화해 봅니다 (읽기만, 값은 출력 안 함)
```

### 보관함 암호화 키 교체

암호문은 `v2:<키ID>:<iv>:<tag>:<cipher>` 이고, `필드:사용자id` 문맥(AAD)에 묶여 있습니다(`src/crypto/crypto-fields.ts`).
부팅할 때 현재 키가 아닌 암호문(이전 키·v1·평문 레거시)을 찾아 현재 키로 다시 암호화합니다(listen 전, `updated_at` 은 그대로).

1. 새 키를 `CRYPTO_KEYS` 맨 앞에 추가합니다 — `k2612:<새 시크릿>,k2609:<이전 시크릿>` → 배포(또는 재시작). 부팅 로그 `[Crypto] 재암호화 N/N건 → k2612`
2. `crypto-check` 결과에 이전 키 건수가 0 인지 확인합니다(배포 로그에도 남습니다).
3. 이전 키를 빼고 배포합니다. 이전 키로 된 암호문이 남아 있으면 배포 전 점검과 부팅이 멈추고 남은 위치(`table.column#id`)를 알려 줍니다.

> DB 백업(매일, 30일 보관)에는 그 시점의 암호문이 들어 있습니다. 뺀 키의 값은 30일 동안 서버 밖에 보관해 두어야 그 기간의 백업을 복원할 수 있습니다(복원 후 키를 다시 넣고 부팅하면 재암호화됩니다).

## 모듈 구조

```text
src/
├── auth/          # Google OAuth + JWT 인증 (+ 새 기기 로그인 감지)
├── transaction/   # 수입/지출 내역 (반복 자동생성)
├── saving/        # 예적금
├── subscription/  # 구독 서비스
├── exchange-rate/ # 환율 조회 (외화 구독 원화 환산, 10분 캐시)
├── asset/         # 순자산 요약/추이 (현금+예적금+투자 집계) + 주식모아 투자 합계 받기(investment_summary, ADR 0011)
├── notification/  # 알림
├── calendar/      # 캘린더
├── security/      # 로그인 세션 + 마스터 잠금(Vault) + 열람 기록 조회
├── access-log/    # 보관함 접근 감사 로그 (전역)
├── settings/      # 사용자 설정
├── category/      # 카테고리 관리
├── search/        # 통합 검색
├── dashboard/     # 대시보드 요약 + 현금흐름 예측 + D-day
├── credential/    # 계정 보관함 (AES + 백업코드 + 엑셀)
├── file/          # 파일 보관함 (Backblaze B2)
├── export/        # 데이터 내보내기 (JSON/ZIP)
├── import/        # 데이터 가져오기 (계정 JSON 복원)
├── maintenance/   # 예약 작업 9개 (@Job — 알림·반복거래·구독 결제일·주식모아 투자 합계 받기·외부 일정 받기·순자산 스냅샷·휴지통·DB 백업·공휴일)
├── recurring-schedule/ # 자동이체 설정 (반복거래 규칙 — 크론이 이 규칙대로 회차를 만든다)
├── transaction-favorite/ # 거래 즐겨찾기 (자주 쓰는 내역을 오늘 날짜로 불러오기)
├── holiday/       # 공휴일 (공공데이터포털 특일 정보, 연도별 캐시)
├── mail/          # SMTP 메일 발송 (이메일 코드 로그인 등)
├── push/          # 웹 푸시 구독/발송 (VAPID)
├── system-log/    # 시스템 로그 (크론 등 백그라운드 작업 실행 기록)
├── health/        # 헬스체크
├── meta/          # GET /_meta 에 붙는 구역 (예약 작업·아웃박스·알림 채널)
├── config/        # 환경변수 검증(env.ts)·배포 전 점검(check-env)·외부 연결 설정
├── crypto/        # 암호화 컬럼 목록·문맥(AAD)·키 설정, 부팅 시 점검·재암호화, 배포 전 점검(crypto-check)
├── common/        # 데모 계정 판별·KST 날짜·vault 유틸 (CryptoService 는 core-security, ClientInfo 는 core-logging)
└── prisma/        # PrismaService / PrismaModule (어댑터는 core-db withKstDateTime 으로 감싼다)
```

> 보안 엔드포인트(reveal/totp/복호화)는 `@nestjs/throttler` 로 분당 호출을 제한합니다. 마스터 잠금이 켜져 있으면 `x-vault-token` 헤더가 필요합니다.

## API 문서

개발 서버를 실행한 뒤 <http://localhost:8000/api-docs> (Swagger) 에서 봅니다.
