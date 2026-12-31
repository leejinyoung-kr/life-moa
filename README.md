# 생활모아 (life-moa)

**이름 풀이:** 생활(life) + 모아 — 생활에 쓰는 것을 한곳에 모은다는 뜻입니다. 「모아」가 하는 일, life 가 모으는 대상이고, 화면 이름은 life 를 「생활」로 옮겨 순한글로 지었습니다.

돈 · 계정 · 파일 · 일정을 한곳에 두는 1인용 생활 장부입니다.

**데모: <https://lifemoa-demo.tailba78c1.ts.net>** — 로그인 화면의 "데모로 둘러보기"를 누르면 샘플 데이터가 든 계정으로 들어갑니다. 계정 보관함 잠금 비밀번호는 `demo1234` 이고, 데이터는 매일 새벽 4시(KST)에 처음 상태로 돌아갑니다.

## 기능

| 영역 | 하는 일 |
| --- | --- |
| 가계부 | 수입 · 지출 · 예적금, 자동이체 · 반복거래, 자주 쓰는 거래 즐겨찾기 |
| 구독 · 자산 종합 | 구독 결제일 관리, 월별 순자산 추이, 현금흐름 예측 |
| 계정 보관함 | 사이트 계정 · 비밀번호 · TOTP · 백업 코드를 암호화해 보관, 열람할 때마다 기록 |
| 파일 보관함 | 서류 파일 (Backblaze B2) — 폴더 · 전체 검색 · ZIP 다운로드 |
| 캘린더 | 직접 넣은 일정(양력 · 음력) + 구독 결제일 · 예적금 만기 · 공휴일 + 다른 개인 앱에서 받아 온 할 일(10분마다, 읽기 전용) |
| 보안 · 알림 | 로그인 기기 · 세션 관리, 마스터 잠금, 결제 · 만기 알림(웹 푸시) |
| 검색 · 내보내기 | 거래 · 계정 통합 검색, 데이터 내보내기(JSON · ZIP) · 계정 JSON 가져오기 |

## 화면

![대시보드 — 이번 달 돈 흐름과 다가오는 결제](docs/screenshots/dashboard.png)

| 계정 보관함 | 캘린더 | 휴대폰 (PWA) |
| --- | --- | --- |
| ![계정 보관함 — 잠금 상태, 2FA 미설정 경고](docs/screenshots/credentials.png) | ![캘린더 — 직접 넣은 일정과 구독 결제일](docs/screenshots/calendar.png) | ![휴대폰 대시보드 — 아래 탭 메뉴](docs/screenshots/mobile.png) |

2026-11-27 로컬에서 샘플 데이터로 찍었습니다.

## 지금 상태

홈서버에서 직접 운영하며 매일 씁니다. 변경은 `develop` 에 모아 2주에 한 번 `main` 에 올리고, 급한 오류만 바로 고쳐 올립니다. `main` 에 push 하면 검사 뒤 홈서버에 자동 배포됩니다 (순서는 아래 「로컬 실행」 끝). 데모는 같은 코드를 따로 띄운 인스턴스라 배포 때 같이 갱신됩니다.

## 구조

```mermaid
flowchart LR
  user([PC · 휴대폰 PWA]) -->|HTTPS| ts[Tailscale Funnel 사이드카]
  subgraph homeserver[홈서버 · Docker Compose]
    ts --> ng[Nginx<br/>업로드 · 로그인 횟수 제한]
    ng -->|/| fe[frontend<br/>Next.js]
    ng -->|/api| be[backend<br/>NestJS + Prisma]
    be --> db[(MariaDB<br/>여러 앱 공용)]
  end
  be -->|파일| b2[(Backblaze B2)]
  be -->|웹 푸시| push[브라우저 푸시 서비스]
  gh[GitHub main push] -->|self-hosted runner| homeserver
```

모듈 · 예약 작업 · 더 자세한 그림은 [docs/architecture.md](docs/architecture.md) 에 있습니다.

- 화면과 API 를 한 주소(`/` · `/api`)로 묶어 CORS · 쿠키 설정이 단순합니다.
- 데모는 같은 코드를 `DEMO_MODE` 로 따로 띄운 인스턴스입니다. DB · 파일 버킷 · 주소가 운영과 완전히 분리돼 있습니다 ([docker-compose.demo.yml](docker-compose.demo.yml)).
- 암호화 · 인증 · 예약 작업 · 알림 같은 공통 부분은 여러 개인 프로젝트가 같이 쓰는 라이브러리 young-core(`@leejinyoung-kr/core-*`)로 뽑아 두었습니다. 개인용이라 레포는 비공개이고, 설계와 핵심 코드는 [docs/core-libraries.md](docs/core-libraries.md) 에 요약했습니다.
- 순자산의 「투자」 는 따로 만든 투자 현황 앱(비공개)에서 합계 한 줄을 매일 받아 옵니다 ([ADR 0011](docs/adr/0011-move-investments-to-stock-moa.md)).

| 구분 | 기술 |
| --- | --- |
| Frontend | Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · TanStack Query · PWA |
| Backend | NestJS 11 · Prisma 7 · MariaDB 11 |
| 인증 | Google OAuth · 이메일 인증 코드 (허용 목록) + JWT, 새 기기 로그인 알림 |
| 인프라 | Docker Compose · GitHub Actions(self-hosted runner) · Tailscale Funnel · Nginx · Backblaze B2 |

## 기술 선택 이유

- **홈서버 + Tailscale Funnel** — 혼자 쓰는 앱이라 클라우드 비용 대신 집 서버를 씁니다. 공유기 포트를 열지 않고 HTTPS 주소를 받을 수 있습니다. Funnel 은 노드 하나에 포트 세 개까지만 열려서, 앱마다 Tailscale 컨테이너를 붙여 앱 하나 = 주소 하나로 둡니다.
- **NestJS + Prisma** — 모듈 · 가드 · 인터셉터 구조가 인증 · 감사 로그 · 레이트 리밋을 전역으로 거는 데 맞습니다. 스키마와 마이그레이션 이력을 한 파일로 관리합니다.
- **MariaDB 공용 인스턴스** — 홈서버의 다른 앱들과 MariaDB 하나를 나눠 쓰고, 앱마다 데이터베이스 · 전용 사용자를 둡니다.
- **Backblaze B2** — S3 호환 API 라 SDK 를 그대로 쓰고, 개인 용량에서는 저장 비용이 거의 들지 않습니다.
- **공통 라이브러리 분리** — 같은 기능을 프로젝트마다 다시 만들지 않으려고 패키지로 뺐습니다. 암호문 형식은 언어 무관 명세와 테스트 벡터로 고정해 두어, 다른 언어(Java) 프로젝트와도 같은 암호문을 읽고 씁니다.

> 위 이유는 2026-10 공개 준비 때 정리한 것입니다. 당시에는 AI 제안을 그대로 따랐고, 대안 비교는 [docs/adr/](docs/adr/README.md) 에서 사후에 하고 있습니다 — 아래 「AI가 한 것 / 내가 한 것」.

## 해결한 문제

### 1. 계정 보관함 암호화 — 키를 바꿔도 멈추지 않게

비밀번호 · TOTP 시크릿 · 백업 코드는 AES-256-GCM 으로 암호화합니다. 처음엔 키 하나로 암호화만 했는데, 그러면 키를 바꿀 수 없고 다른 행의 암호문을 옮겨 붙여도 풀립니다.

- **키링**: `CRYPTO_KEYS` 에 `<키ID>:<시크릿>` 를 여러 개 두고 첫 번째로 암호화합니다. 암호문에 키 ID 가 들어 있어 옛 키로 된 것도 읽힙니다.
- **AAD(추가 인증 데이터)**: 암호문을 "어느 필드 · 어느 사용자" 문맥에 묶었습니다. 다른 사용자나 다른 컬럼으로 옮긴 암호문은 복호화에 실패합니다.
- **부팅 시 재암호화**: 서버가 뜰 때 전체를 복호화해 보고, 현재 키가 아닌 암호문은 새 키로 다시 암호화합니다(compare-and-swap 이라 사용 중에도 안전합니다). 설정에 없는 키가 쓰인 암호문이 있으면 부팅을 멈춥니다.
- **배포 전 점검**: 배포 워크플로가 새 컨테이너로 바꾸기 전에 전체 복호화를 먼저 돌려 보고, 실패하면 배포를 멈춥니다.
- **쓰기 가드**: Prisma 확장으로 암호문 컬럼에 평문이 들어가는 것을 막습니다. 읽을 때 자동 복호화는 일부러 하지 않습니다. 열람은 마스터 잠금 · 감사 로그 · 레이트 리밋을 거치는 별도 동작으로 남깁니다.

코드: 점검 · 재암호화 [backend/src/crypto/](backend/src/crypto/) · 배포 단계 [deploy-home-server.yml](.github/workflows/deploy-home-server.yml) · 암복호화 본체 요약 [core-libraries.md §1](docs/core-libraries.md#1-암호화--core-security)

### 2. 알림과 웹 푸시를 한 트랜잭션으로 — 트랜잭션 아웃박스

알림 행을 저장한 뒤 푸시를 바로 보내면, 저장이 롤백돼도 푸시는 이미 나가 있고 푸시가 실패하면 그대로 사라집니다.
알림을 만드는 트랜잭션 안에서 푸시 메시지를 `outbox_message` 테이블에 같이 적재하고, 커밋된 것만 따로 발송합니다.
발송 선점은 compare-and-swap, 멱등 키로 같은 알림이 두 번 적재되는 것을 막고, 실패는 재시도한 뒤 마지막 실패만 시스템 로그에 남깁니다.
보내고 기록하기 전에 프로세스가 죽으면 한 번 더 갈 수 있습니다(at-least-once).

코드: 저장소 [outbox.store.ts](backend/src/push/outbox.store.ts) · 적재 [notification.service.ts](backend/src/notification/notification.service.ts) · 발송기 요약 [core-libraries.md §3](docs/core-libraries.md#3-트랜잭션-아웃박스--core-notification)

### 3. 예약 작업이 겹치거나 죽어도 다음 실행이 막히지 않게

DB 백업 · 알림 · 반복거래 등 예약 작업 9개를 실행마다 `job_run` 에 기록합니다. 같은 작업이 이미 돌고 있으면 건너뛰고(유니크 키), 정해진 시간(lease) 안에 끝나지 않거나 배포로 프로세스가 죽어 `running` 으로 남은 기록은 lease 가 지나면 실패로 마감해 다음 실행을 막지 않습니다.
사용자별로 도는 작업은 한 사용자가 실패해도 나머지를 다 처리한 뒤 실패로 마감합니다.

코드: 실행 기록 저장소 [job-run.store.ts](backend/src/maintenance/job-run.store.ts) · 작업들 [backend/src/maintenance/](backend/src/maintenance/) · 실행기 요약 [core-libraries.md §2](docs/core-libraries.md#2-예약-작업--core-jobs)

### 4. 홈서버 배포 10 ~ 29분 → 2 ~ 5분

빌드 로그를 단계별로 보니 Dockerfile 의 `COPY` 뒤 `chown -R /app` 한 줄이 `node_modules` 전체를 새 레이어로 한 번 더 쓰느라 9분 넘게 걸렸고, 이미지 export · unpack 도 두 배로 느려져 있었습니다.
앱이 쓰는 곳은 백업 폴더뿐이라, 사용자와 백업 폴더만 `COPY` 앞에서 만들고 나머지는 root 소유 읽기 전용으로 두었습니다.

### 5. 로그아웃한 기기에 푸시가 계속 가던 문제

"전체 로그아웃" 뒤 기기 두 대만 다시 로그인했는데 푸시는 여섯 곳으로 나갔습니다. 푸시 구독이 사용자에만 묶여 있어서 로그아웃 · 세션 종료와 상관없이 남아 있었습니다.
구독을 로그인 세션에 FK(`ON DELETE CASCADE`)로 묶고, 로그아웃 · 세션 종료 때 그 세션의 구독을 같이 지웁니다. 앱을 열 때 지금 기기의 구독을 다시 등록해 빠진 기기가 없게 했습니다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [docs/planning.md](docs/planning.md) | 화면 기획 (디자인 개편), 시안은 [docs/design/](docs/design/) |
| [docs/architecture.md](docs/architecture.md) | 모듈 · 예약 작업 · 화면 목록 · C4 다이어그램 |
| [docs/api.md](docs/api.md) · [docs/erd.md](docs/erd.md) | API · DB |
| [docs/core-libraries.md](docs/core-libraries.md) | 공통 라이브러리(비공개) 설계 · 핵심 코드 요약 |
| [docs/adr/](docs/adr/README.md) | 설계 결정 기록 (소급 · 사후 검토) |
| [docs/runbooks/](docs/runbooks/) | 운영 절차 (데모 · Nginx · 사이드카 장애 · 재배포 · 되돌리기 · 키 교체) |
| [docs/postmortems/](docs/postmortems/2026-10-16-homeserver-disk-build-cache.md) | 운영 사고 회고 (홈서버 디스크 84%) |
| [docs/integration-test.md](docs/integration-test.md) | 통합 테스트 — 화면에서 확인할 것과 본 날 |
| [docs/implementation-notes.md](docs/implementation-notes.md) | 설명할 거리가 있는 개선 (문제 · 원인 · 고친 방법) |
| [docs/index-design.md](docs/index-design.md) · [docs/test-audit.md](docs/test-audit.md) | 인덱스 설계 근거 · 테스트 점검 (사후 검토 초안) |

## 로컬 실행

> 공통 패키지(`@leejinyoung-kr/core-*`)가 비공개 GitHub Packages 에 있어, 패키지 읽기 권한이 있는 계정에서만 설치됩니다. 둘러보기는 위 데모 주소로 하시면 됩니다.

필요한 것: Node.js 26+ · pnpm(corepack) · Docker. DB 는 별도 infra 레포(비공개)의 공용 MariaDB(호스트 `13306`)에 붙습니다. MariaDB 11 하나를 띄우고 `DATABASE_URL` 을 맞추면 됩니다.

```bash
pnpm install

cp backend/.env.example backend/.env
# backend/.env — DATABASE_URL, Google OAuth, ALLOWED_EMAILS, B2, JWT_SECRET · JWT_REFRESH_SECRET · JWT_VAULT_SECRET(서로 다른 값),
#   CRYPTO_KEYS("<키ID>:<시크릿>", 예: echo "k$(date +%y%m):$(openssl rand -hex 32)")
#   — 빠지거나 틀리면 부팅 때 무엇이 틀렸는지 전부 출력하고 멈춥니다

pnpm --filter backend exec prisma generate   # Prisma 타입 생성
pnpm --filter backend exec prisma migrate deploy

# MariaDB 를 직접 띄웠으면 터미널 두 개에서
pnpm run dev:backend
pnpm run dev:frontend
```

`pnpm run dev` 는 옆 폴더의 infra 레포(`../infra`)로 DB 를 먼저 띄운 뒤 둘을 같이 실행합니다. infra 폴더가 없으면 실패하니 위처럼 따로 실행합니다.

샘플 데이터는 로그인 화면의 「로컬 개발 로그인」 으로 **한 번 로그인한 뒤** 넣습니다. 시드는 그때 있는 사용자에게만 넣어서, 먼저 돌리면 데모 사용자에게만 들어갑니다.

```bash
pnpm --filter backend exec prisma db seed
```

> **시드는 모든 사용자의 가계부 · 예적금 · 구독 · 계정 보관함 등 기존 데이터를 지우고 샘플로 바꿉니다.** 비어 있거나 지워도 되는 DB 에서만 돌리세요.

| 서비스 | 주소 |
| --- | --- |
| Frontend | <http://localhost:3000> |
| Backend API | <http://localhost:8000/api/v1> |
| Swagger | <http://localhost:8000/api-docs> |

배포(홈서버)는 `main` push 때 [deploy-home-server.yml](.github/workflows/deploy-home-server.yml) 이 GitHub 검사([ci.yml](.github/workflows/ci.yml) — lint · 타입 · build · test) → 홈서버에서 이미지 빌드 → 환경 변수 검사 → 마이그레이션 → 전체 복호화 점검 → Nginx 설정 검사 → 컨테이너 교체(Nginx · 사이드카 설정이 바뀌었으면 다시 만들기) → backend · Nginx healthy 대기 → 데모 갱신 순서로 합니다. 운영 절차는 [docs/runbooks/](docs/runbooks/) 에 있습니다.

## AI가 한 것 / 내가 한 것

이 앱은 AI(Claude)와 대화하며 만들었습니다. 설계와 구현은 AI 가 제안한 대로 진행했고, **당시에는 코드 리뷰 · 대안 검토 · 검증을 따로 하지 않았습니다.** 2026-10 부터 결정마다 대안을 사후에 비교하는 [소급 ADR](docs/adr/README.md) 을 쓰며 검토하고 있습니다. 2026-10-20 [ADR 0009](docs/adr/0009-code-management-values-stored-as-code.md) 부터는 결정할 때 AI 가 대안을 먼저 보여 주고 제가 고릅니다. 2026-12-04 에는 다른 AI(Codex)로 전체 코드를 리뷰했고, 그 뒤 코드 변경은 커밋 전에 AI 리뷰(Codex · Claude 리뷰 에이전트)를 거칩니다.

| 영역 | AI (Claude) | 나 |
| --- | --- | --- |
| 기획 · 설계 | 기획서 · 구조 · DB 설계 · 기술 선택 대부분 | 무엇을 만들지, 어떤 기능이 필요한지 정했습니다 |
| 코드 · 테스트 | 프론트 · 백엔드 · 공통 라이브러리 코드와 테스트 대부분 | — |
| 문서 | docs · README · 커밋 메시지 대부분 | — |
| 배포 · 운영 | Dockerfile · compose · 배포 워크플로 · 운영 절차 문서 | 홈서버 장비, sudo 가 필요한 작업과 설치 명령 실행, Google Cloud 콘솔 같은 외부 설정, `main` 배포 시점 |
| 공개 | 공개 준비 계획 · 이력 비밀값 검사 · 데모 인스턴스 구성 | 이름 변경(doc-nexus → life-ledger)과 public 공개, 공통 라이브러리 young-core 는 비공개로 두기로 정했습니다 |
| 확인 · 사용 | 고친 뒤 로컬 화면을 브라우저 도구로 확인 (처음부터, 2026-08-08 dev-login 이 생긴 뒤로는 로그인이 필요한 화면도) | 고친 뒤 로컬에서 직접 보고 배포 (처음부터), 매일 쓰는 실사용 |

- 커밋 399개(2026-10-17 기준) 중 243개에 AI 공동 작성 표시(`Co-Authored-By: Claude`)가 있습니다. 표시가 없는 커밋을 누가 썼는지는 따로 가르지 않았습니다.
- AI 가 만든 코드가 실제로 틀려 나중에 고친 흔적도 커밋에 남아 있습니다 — 예: refresh 쿠키 `SameSite` (`487811a`, AI 가 찾음), 순자산 이중 계산 (`b543eb8`, AI 가 찾음), 로그아웃한 기기로 가던 푸시 (`ed475ce`, 위 「해결한 문제 5」 — 제가 쓰다가 발견). 무엇이 왜 틀렸는지는 ADR 과 함께 정리하고 있습니다.
- 배포 때 DB 마이그레이션 자동 적용 (2026-06 ~ 08, [ADR 0004](docs/adr/0004-auto-migrate-on-deploy.md)): 처음에는 자동 적용이 위험해 보여 제가 뺐고(06-27), 홈서버에서 매번 손으로 적용하기 번거로워 제가 다시 자동으로 되돌렸습니다(08-01).
- DB 하나를 여러 앱이 같이 쓰기 (2026-07-18, [ADR 0006](docs/adr/0006-shared-mariadb-per-app-user.md)): 프로젝트마다 DB 컨테이너를 띄우는 것보다 MariaDB 하나에 데이터베이스 이름만 달리해 관리하는 편이 낫다고 보고 제가 정했습니다.
- 공개 준비 기능 정리 (2026-10-13, [계획서](docs/archive/2026-10-13-public-release-plan.md) 「정해진 것」): 쓰는 기능 · 안 쓰는 기능 목록은 제가 뽑았고, AI 가 화면 정리안으로 정리했습니다.
- 디자인 겉모양 되돌림 (2026-10-14, `932301b`): 개편한 시안이 너무 AI 스러워서 제가 개편 전(초록 · 흰 카드) 쪽으로 되돌리기로 했습니다. 되돌린 겉모양 구현은 AI 가 했습니다.
- 코드 관리 값을 이름 대신 코드로 저장 (2026-10-20, [ADR 0009](docs/adr/0009-code-management-values-stored-as-code.md)): 대안 · 추천 · 운영 데이터 확인은 AI, 고른 것은 저입니다(둘 다 AI 추천안).
- DB 시각을 실제 값 KST 로 바꾼 것 (2026-10-28, infra ADR 0008 · [구현 노트](docs/implementation-notes.md)): HeidiSQL 로 운영 DB 시각이 9시간 이른 것을 제가 발견했습니다. AI 는 UTC 유지(안 1)를 추천했고, 저는 실제 값 KST(안 3)를 골랐습니다. 진행 순서 · 감싸기 위치 · 전환 방법 · 전환 시간은 AI 가 대안과 추천을 보여 주고 제가 추천대로 골랐습니다. 구현은 AI 가 했습니다.
- 사이드카 뒤에 Nginx 를 둔 것 (2026-11-02, [ADR 0010](docs/adr/0010-nginx-behind-tailscale-sidecar.md)): Nginx 를 써 보려는 것이 계기였습니다(저). 대안 비교 · 설정 · 로컬 시험 · 배포 워크플로는 AI, 이 앱에만 넣기 · 데모 포함 · 범위(로그인 횟수 제한 · gzip)는 대안 중 제가 골랐습니다. 그 전제로 운영 `TRUST_PROXY` 가 비어 있던 것을 AI 가 실측해 바로잡았습니다(공개 접속 확인은 제 휴대폰으로).
- 로그인 갱신 토큰의 재사용 허용 · 감지 (2026-11-18, [ADR 0001](docs/adr/0001-jwt-access-refresh-rotation.md)): 휴대폰에서 강제 로그아웃된 것이 계기였습니다. 방식은 AI 가 제안했고, 진행 여부와 허용 시간(15초)은 제가 정했습니다.
- 투자 기능을 주식모아(비공개)로 옮긴 것 (2026-11-25, [ADR 0011](docs/adr/0011-move-investments-to-stock-moa.md)): 떼어 내는 것은 제가 정했습니다. 순자산에 합계를 받아 오는 방법 · 데모 값 · 두 앱 연결 경로 · 배포를 둘로 나누는 순서는 AI 가 대안과 추천을 보여 주고 제가 추천안을 골랐습니다.
- 전체 코드 리뷰 (2026-12-04, [구현 노트](docs/implementation-notes.md)): Codex 가 95건을 지적했고, 그 가운데 실제 문제를 AI 가 고쳤습니다. 의존성 취약점 경고도 149건에서 0건으로 줄였습니다.
- 2FA 백업코드를 붙여 넣기로 바꾼 것 (2026-12-05): 앱이 만든 코드는 대상 사이트에서 쓸 수 없다는 것을 Codex 가 짚었고, 대안(기능 빼기 · 안내만 넣기 · 직접 붙여 넣기) 중 제가 골랐습니다.
- 가계부 카테고리 상위 5 · 구독 자동 등록 시각 (2026-12-07, [계획](docs/archive/2026-12-06-ledger-category-top5-subscription-plan.md)): 대분류 기준 가로 막대, 결제일 당일 오전 8시 등록, 달 선택박스는 제가 정했습니다. 1900년 달까지 나오던 목록도 제가 쓰다가 발견했습니다. 구현은 AI 가 했습니다.
- 코드 구조 정리 (2026-12-11, [구현 노트](docs/implementation-notes.md)): 화면은 `api/` 함수와 `queries/` 훅만 부르게 바꾸고 Prettier · 린터 규칙 · 구조 검사를 넣었습니다. 구현은 AI 가 했습니다.
- 통합 테스트 (2026-12-22, [통합 테스트](docs/integration-test.md)): 로컬 화면은 AI 가 브라우저로 돌렸고, 걸린 버그를 AI 가 고쳤습니다. 운영 화면은 제가 확인했습니다.
- 다른 앱의 할 일을 캘린더로 받아 오기 (2026-12-23, [ADR 0012](docs/adr/0012-pull-external-calendar-feed.md)): 같은 일정을 두 앱에 두 번 넣지 않게 하자는 것은 제가 정했습니다. 방식은 AI 가 셋을 비교했고, Codex 점검에서 나온 문제를 보고 「10분마다 전체 목록을 받아 맞추기」 로 바꿔 추천한 것을 제가 채택했습니다. 구현은 AI 가 했습니다.
- ADR 「다시 정한다면」 칸 (2026-11-02): 제 요청으로 AI 가 기록을 보고 초안을 썼습니다(0003 은 제가 쓴 칸). 각 칸에 "AI 초안" 표시가 있고, 제 판단이 아니라 읽고 고칠 초안입니다.

## 이름 바꾼 기록

doc-nexus → life-ledger(LifeLedger, 2026-10-15) → `life-moa`(생활모아, 2026-11-17). 옛 주소는 GitHub 가 새 주소로 연결합니다.
