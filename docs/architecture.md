# 생활모아 — Architecture

- **출처**: `backend/src/` · `frontend/` · `docker-compose.yml` · `.github/workflows/deploy-home-server.yml`
- **관련 문서**: [api.md](api.md) · [erd.md](erd.md) · [adr/](adr/README.md)

## Overview

돈 · 계정 · 파일 · 일정을 한곳에 두는 1인용 생활 장부

## Stack

| Layer | Tech | 상태 |
| --- | --- | --- |
| Frontend | Next.js 16.4 (App Router), React 19, TypeScript, Tailwind CSS v4 | 구현 완료 |
| 상태관리 | TanStack Query (React Query) — queries/query · keys | 전 페이지 전환 완료 |
| Backend | NestJS 11, TypeScript | 27개 모듈 구현 완료 (AppModule 제외, prisma · crypto-audit 포함. `/_meta` 는 코어 MetaModule) |
| ORM | Prisma | 구현 완료 |
| DB | MariaDB 11 | 24개 테이블 구현 완료 |
| Auth | Google OAuth 2.0 + JWT (전역 가드 + 새 기기 감지) | 구현 완료 |
| Rate-limit | @nestjs/throttler | 구현 완료 |
| 암호화 | AES-256-GCM(`CRYPTO_KEYS` 키링 + 필드·사용자 AAD, 부팅 시 자동 재암호화, 암호문 컬럼 평문 저장은 Prisma 쓰기 가드가 차단) / 마스터잠금 scrypt | 구현 완료 |
| Storage | Backblaze B2 (@aws-sdk/client-s3, presigned) | 구현 완료 |

## Ports

| Service | Port |
|---------|------|
| Frontend | 3000 |
| Backend | 8000 |
| DB (infra 공용 MariaDB) | 13306 |
| Prisma Studio | 5555 |
| 데모 인스턴스 (홈서버) | frontend 3010 · backend 8010 |
| nginx (홈서버 · 데모, 컨테이너 안) | 80 (사이드카가 보내는 곳) · 8081 (healthcheck 전용, 루프백) — 호스트에 열지 않는다 |

## C4 다이어그램

코드 · 설정에서 확인한 연결만 그렸다 (2026-10-18, 일정 피드는 2026-12-24 더함). 각 연결을 확인한 곳은 아래 표에 있다. 결정의 배경은 [docs/adr/](adr/README.md).

### Level 1 — 시스템 맥락

```mermaid
flowchart LR
  user([사용자 1명<br/>PC 브라우저 · 휴대폰 PWA])
  visitor([데모 방문자])
  ll[생활모아]
  google[Google OAuth]
  smtp[SMTP 메일 서버]
  pushsvc[브라우저 푸시 서비스<br/>FCM · Mozilla · Windows · Apple]
  b2[(Backblaze B2<br/>파일 저장)]
  holiday[공공데이터포털<br/>특일 정보 API]
  fx[환율<br/>Frankfurter]
  stock[주식모아<br/>비공개 투자 앱]
  feed[다른 개인 앱<br/>일정 피드]
  gh[GitHub<br/>Actions · Packages]

  user -->|HTTPS| ll
  visitor -->|HTTPS · 데모 인스턴스| ll
  user -.->|로그인 동의 화면| google
  ll -->|OAuth 코드 교환| google
  ll -->|이메일 인증코드| smtp
  ll -->|웹 푸시 VAPID| pushsvc
  pushsvc -->|알림| user
  ll -->|파일 저장 · presigned URL 발급| b2
  user -.->|presigned URL 로 다운로드| b2
  ll -->|올해 · 내년 공휴일 캐싱| holiday
  ll -->|달러 구독 원화 환산| fx
  ll -->|투자 합계 · 하루 한 번| stock
  ll -->|할 일 일정 · 10분마다| feed
  gh -->|main push → 홈서버 배포<br/>코어 패키지 설치| ll
```

### Level 2 — 컨테이너

```mermaid
flowchart LR
  browser[브라우저 · PWA<br/>서비스 워커]

  subgraph home[홈서버 · compose 프로젝트 life-moa]
    ts[tailscale 사이드카<br/>Funnel 443 · serve.json]
    ng[nginx 1.30<br/>길 나누기 · 업로드 · 로그인 횟수 제한]
    fe[frontend<br/>Next.js 16 standalone · :3000]
    be[backend<br/>NestJS 11 + Prisma · :8000<br/>예약 작업 · 아웃박스 발송]
    vol[(db_backups 볼륨<br/>매일 04시 덤프)]
  end

  subgraph infra[compose 프로젝트 infra · 네트워크 infra]
    db[(MariaDB 11<br/>DB · 사용자 lifemoa)]
  end

  b2[(Backblaze B2)]
  ext[Google OAuth · SMTP · 푸시 서비스<br/>공휴일 · 환율 API]
  stock[주식모아 backend<br/>비공개 투자 앱]
  feed[다른 개인 앱 backend<br/>일정 피드]

  browser -->|HTTPS| ts
  ts -->|HTTP| ng
  ng -->|"/"| fe
  ng -->|"/api"| be
  be -->|Prisma · mariadb:3306| db
  be -->|mariadb-dump| vol
  be -->|업로드 · 삭제 · presigned 발급<br/>S3 API| b2
  browser -.->|presigned URL| b2
  be --> ext
  be -->|투자 합계 · 내부 API| stock
  be -->|할 일 일정 · 내부 API| feed
```

- 화면(`/`)과 API(`/api`)가 같은 origin 이다. 브라우저가 API 를 직접 부른다 — frontend 서버는 backend 를 부르지 않는다(compose 의 `BACKEND_URL` 은 frontend 코드에서 쓰는 곳이 없다).
- 컨테이너 포트는 `127.0.0.1` 에만 열린다. 밖에서는 사이드카 → nginx 로만 들어온다. 사이드카는 길 · 주소 · 인증서 · Funnel 만, 경로 나누기 · 업로드 한도 · 로그인 횟수 제한 · gzip · 진짜 IP 는 nginx 가 맡는다 ([ADR 0010](adr/0010-nginx-behind-tailscale-sidecar.md), 2026-11-02).
- 로컬 개발은 사이드카 없이 frontend `:3000` · backend `:8000` 을 따로 띄운다(같은 호스트 · 다른 포트).
- 데모 인스턴스는 같은 그림을 한 벌 더 띄운 것이다 — 프로젝트 `life-moa-demo`, 사이드카 `lifemoa-demo`, DB `lifemoa_demo`(같은 MariaDB), 데모 B2 버킷. SMTP · VAPID 는 비운다.

| 연결 | 확인한 곳 |
| --- | --- |
| 사이드카 → nginx, Funnel | `docker-compose.yml` `tailscale` · `tailscale/serve.json` |
| nginx → frontend · backend | `docker-compose.yml` `nginx` · `nginx/default.conf` |
| 브라우저 → API (같은 origin) | `frontend/lib/api.ts` 의 `NEXT_PUBLIC_API_URL` |
| backend → MariaDB | `docker-compose.yml` `DATABASE_URL` · 외부 네트워크 `infra` |
| backend → 덤프 볼륨 | `maintenance/db-backup-cron.service.ts` · 볼륨 `db_backups` |
| backend → B2 · 브라우저 → B2 | `file/file.service.ts` (`putObject` · `getDownloadUrl` 5분) · `env.ts` `B2_*` |
| backend → Google | `auth/` (`core-auth` Google 전략) · `env.ts` `GOOGLE_*` |
| backend → SMTP | `mail/` · `env.ts` `SMTP_*` (비면 꺼짐) |
| backend → 푸시 서비스 | `push/webpush.channel.ts` · `push/dto/subscribe.dto.ts`(endpoint 허용 주소) · `env.ts` `VAPID_*` |
| backend → 공휴일 API | `holiday/holiday.service.ts` (`apis.data.go.kr`) |
| backend → 환율 | `exchange-rate/exchange-rate.service.ts` (Frankfurter — 달러 구독 원화 환산 · 대시보드) |
| backend → 주식모아 | `asset/investment-summary.service.ts` (내부 API, 홈서버 컨테이너끼리 — `env.ts` `STOCKMOA_INTERNAL_*`, 비면 꺼짐) |
| backend → 다른 개인 앱 일정 피드 | `calendar/external-calendar.service.ts` (홈서버 컨테이너끼리 — `env.ts` `EXTERNAL_CALENDAR_*`, 비면 꺼짐) |
| GitHub → 홈서버 | `.github/workflows/deploy-home-server.yml` (`runs-on: self-hosted`, `NPM_READ_TOKEN`) |

## 데모 인스턴스

같은 코드를 `DEMO_MODE=true` · `NEXT_PUBLIC_DEMO_MODE=true` 로 따로 띄운다(`docker-compose.demo.yml`, DB `lifemoa_demo`, Tailscale `lifemoa-demo`).

- 로그인 화면은 '데모로 둘러보기' 하나 → `POST /auth/demo`(데모 모드에서만 등록되는 라우트)가 데모 사용자 세션을 준다.
- 계정 삭제 · 마스터 잠금 변경/해제 · 다른 기기 로그아웃(단건 · 전체)은 `assertNotDemo` 가 403 으로 막는다. 파일은 `STORAGE_QUOTA_MB` 한도(화면 사용량 바도 이 한도 기준).
- 방문자 모두가 한 계정을 같이 써서, 방문자 IP 는 저장하지 않는다(`storableIp` — 세션 · 열람 기록에 「IP 숨김(데모)」). 로그인마다 새 세션을 만들고 새 기기 알림은 보내지 않는다 (2026-12-30).
- 매일 KST 04:00 홈서버 crontab 이 `prisma/demo-reset.ts` 로 데이터를 비우고 시드 + 마스터 잠금(`demo1234`)을 다시 건다.
- 운영 절차: [runbooks/demo-operations.md](runbooks/demo-operations.md) (2026-11-02 끝난 공개 준비 계획 "5단계" 에서 옮김).

## 백엔드 모듈

| 모듈 | 경로 prefix | 상태 |
| --- | --- | --- |
| auth | /auth | 구현 완료 |
| transaction | /transactions | 구현 완료 |
| transaction-favorite | /transaction-favorites | 구현 완료 |
| recurring-schedule | /recurring-schedules (자동이체 설정 — 반복거래 규칙. 회차는 크론이 이 규칙대로 만든다) | 구현 완료 |
| saving | /savings | 구현 완료 |
| exchange-rate | (환율 조회 — 구독 · 대시보드 · 예약 작업이 같이 쓴다. 2026-11 옛 투자 시세 조회에서 떼어 냈다) | 구현 완료 |
| subscription | /subscriptions | 구현 완료 |
| asset | /assets (순자산 요약/추이 — 현금+예적금+투자 집계. 투자는 주식모아에서 받은 합계 `investment_summary`, ADR 0011) | 구현 완료 |
| calendar | /calendar (실제 일정 + 구독결제·예적금만기 가상 이벤트) | 구현 완료 |
| holiday | (컨트롤러 없음 — 공휴일 · 대체공휴일 조회 · 연도별 캐시, calendar · 크론이 쓴다) | 구현 완료 |
| notification | /notifications (알림 인박스. 알림 생성과 웹푸시 적재를 한 트랜잭션으로 묶는다 — `createWithPush`) | 구현 완료 |
| security | /security (로그인 세션 + 마스터잠금 Vault. 열람 기록은 `/security/access-logs`) | 구현 완료 |
| access-log | (전역, /security/access-logs로 노출) | 구현 완료 |
| settings | /settings | 구현 완료 (프로필 · 데이터 탭) |
| category | /categories | 구현 완료 |
| search | /search | 구현 완료 |
| dashboard | /dashboard (요약·현금흐름예측·D-day) | 구현 완료 |
| credential | /credentials | 구현 완료 |
| file | /files (Backblaze B2) | 구현 완료 |
| export | /export | 구현 완료 |
| import | /import | 구현 완료 |
| maintenance | (크론 9개 — 알림·반복거래·주식모아 투자 합계 받기·외부 일정 받기·순자산 스냅샷·DB 백업·구독 결제일 갱신·공휴일 사전 캐싱·소프트삭제 항목 자동정리) | 구현 완료 |
| mail | (SMTP 메일 발송 — 이메일 코드 로그인 등, 미설정 시 no-op) | 구현 완료 |
| push | /push (웹 푸시 구독/발송 — VAPID + 발송 아웃박스: 커밋된 것만 발송·멱등키·재시도·원본 에러 보존) | 구현 완료 |
| system-log | /system-logs (백그라운드 작업 실행 로그 — 크론 등, 조회 전용) | 구현 완료 |
| health | /health (헬스체크 — 공개, DB 핑) | 구현 완료 |
| prisma · crypto-audit | (컨트롤러 없음 — DB 연결(core-db KST 감싸기 · 암호문 쓰기 가드), 부팅 시 암호문 점검 · 재암호화) | 구현 완료 |
| meta | /_meta (운영 상태 — 빌드 커밋·설치된 코어 패키지 버전 + 예약 작업 마지막 성공·아웃박스 적체·켜진 알림 채널. 경고는 `warn` 한자리에. 로그인 필요) | 구현 완료 |

## 크론 스케줄러

`@leejinyoung-kr/core-jobs` 기반(2026-09-20 `@nestjs/schedule` 에서 전환), `backend/src/maintenance/`에 위치. 각 작업은 `@Job({ name, cron, leaseMs })` 으로 등록하고, `AppModule` 의 `JobsModule.forRoot({ timeZone: 'Asia/Seoul' })` 가 KST 기준으로 실행한다(컨테이너도 `TZ=Asia/Seoul`). 부팅 로그에 작업 목록과 다음 실행 시각이 찍힌다.

공통 동작(작업 코드에 try/catch·요약 로그를 따로 쓰지 않는다):

- **실행 기록**: 실행마다 `job_run` 1행 — 시작·종료·상태·요약(작업이 돌려준 문자열)·원본 에러. 실패하면 시스템 로그에도 `예약 작업 실패: <작업>`
- **겹침 방지**: 같은 작업이 이미 돌고 있으면 건너뛴다(`running_key` 유니크)
- **lease**: 작업별 제한 시간 안에 끝나지 않으면 `failed(lease_expired)` 로 마감하고 다음 실행을 막지 않는다. 배포·장애로 프로세스가 죽어 `running` 으로 남은 행도 lease 가 지나면 같은 식으로 마감된다
- 사용자별로 도는 작업은 일부 사용자가 실패해도 나머지를 다 처리한 뒤 실행을 실패로 마감한다(`job-result.ts` 의 `finishPerUser` — 사용자별 원인은 시스템 로그).

| 일정 | 작업 이름 · lease | 파일 | 내용 |
| --- | --- | --- | --- |
| 매일 08:00 | `subscription-roll-forward` · 5분 | subscription-cron.service.ts | 결제일(`next_payment_date`)이 오늘(KST)보다 지난 구독을 주기(월/연/주)만큼 넘겨 오늘 이후 첫 결제일로 갱신 — 오늘 결제는 대시보드 D-day · 캘린더 · 체험 배너에 그날 남도록 넘기지 않는다. 월/연 주기는 원래 결제일(`billing_day`)로 맞추고 그 달에 없으면 말일로 — 31일 결제는 2/28 → 3/31 로 되돌아간다(`billing-date.util.ts`). 체험(`trial`)은 종료일이 지나면 유료 전환으로 보고 `active` 로 바꾸고, 일시정지(`paused`)는 건드리지 않는다. 가계부 자동 등록(`auto_ledger`)이 켜진 구독은 오늘까지의 결제일마다 그 날짜로 지출 내역(`subscription_id` 연결, 지운 것 포함 같은 날짜는 건너뜀 — 다음 날 넘길 때 다시 만들지 않는다)을 만든다 — 결제일 당일 아침에 보이게(2026-12-07, 전에는 다음 날 00:05). 메모는 구독 메모를 그대로 옮긴다. USD 는 그때 환율로 원화 환산하고 환율은 메모에 적지 않는다(실제 카드 결제 금액은 사용자가 고친다). 환율은 새로 만들 USD 내역이 있을 때만 조회하고, 실패하면 그 구독은 결제일도 넘기지 않고 실행을 실패로 마감해 다음 날 다시 한다. 09:00 결제 알림보다 먼저 돈다 |
| 매일 03:00 | `trash-purge` · 10분 | trash-cron.service.ts | soft-delete 후 30일 경과 항목 영구삭제 (거래·예적금·구독·캘린더·계정) + 시스템 로그·작업 실행 기록·끝난 알림 발송(`outbox_message` sent · failed) 90일 경과분 삭제. 휴지통 UI는 없으며 삭제된 항목은 이 크론으로만 정리됨. 테이블 하나가 실패해도 나머지는 계속 지우고 끝에 실패로 마감 |
| 매일 04:00 | `db-backup` · 30분 | db-backup-cron.service.ts | `mariadb-dump` → gzip 압축 후 `backups/`에 저장, 30일 경과 백업 자동 삭제. 실패하면 쓰다 만 파일을 지운다. lease 가 끝나면 `mariadb-dump` 도 함께 종료(signal) |
| 매일 09:00 | `notification-daily` · 10분 | notification-cron.service.ts | 사용자별 알림 생성(예적금 만기 D-30/14/7/1, 구독결제/체험종료 D-7/3/1, 비번회전 90일 경과 후 30일 간격 재알림) + 웹푸시 발송. 매일 반복 알림을 막기 위해 해당 일자에 정확히 일치할 때만 생성. 만기 알림은 설정(`notifMaturity`), 비번회전 알림은 설정(`notifPwRotation`)으로 토글 가능 |
| 매일 09:00 | `recurring-domestic` · 30분 | recurring-cron.service.ts (`run`) | 반복거래(`transaction.service.ts`의 `materializeRecurring`)를 매일 실행. 전체 사용자를 순회하며, 사용자별 실패는 시스템 로그에 남기고 계속 진행한 뒤 실행은 실패로 마감. 처리한 항목이 0건이고 실패도 없으면 완료 로그를 남기지 않는다. 작업 이름은 실행 기록이 이어지게 반복매수(국내)를 같이 하던 때 그대로 — 반복매수(국내 · 해외 `recurring-foreign`)와 투자 현재가 갱신은 2026-11 투자 기능과 함께 뺐다 (ADR 0011) |
| 매일 00:50 | `investment-summary` · 5분 | investment-summary-cron.service.ts | 사용자마다 주식모아 내부 API(`STOCKMOA_INTERNAL_URL` + `/api/v1/internal/summary`, 내부 토큰 · `X-User-Email` 헤더)에서 투자 합계를 받아 `investment_summary` 에 덮어쓴다 — 01:00 순자산 스냅샷이 그 값을 찍는다. 주식모아에 없는 사용자(「사용자 없음」 404)는 건너뛰고, 그 밖의 실패는 마지막 값을 두고 시스템 로그(`asset`)에 남긴 뒤 실행을 실패로 마감. 주소 · 토큰이 없으면(로컬 · 데모) 건너뜀. 부팅 때도 마지막으로 받은 지 20시간이 넘었으면 한 번 받는다 — 배포 직후 「투자」 가 비지 않게 (ADR 0011) |
| 매일 01:00 | `net-worth-snapshot` · 10분 | net-worth-snapshot-cron.service.ts | 사용자별 **어제가 속한 달**(YYYY-MM) 이름으로 지금 총자산(현금+예적금+투자)·현금 총액(`cash_total`)을 upsert — 같은 달엔 매일 덮어써서 다음 달 1일 새벽 저장이 월말 값이 된다(예적금 · 받은 투자 합계는 이력이 없어 지금 값만 찍을 수 있으므로 이름표는 찍은 시점의 달). `total_debt`는 부동산/부채 기능 제거 이후 항상 0, 과거 기록값은 유지. `cash_total`(현금 = 수입 − 지출 − 자산이동)은 자산 요약 API(`/assets/summary`)가 전체 거래를 매번 재집계하지 않고 직전 월말 스냅샷 + 이후 거래 델타로 계산하는 기준점. 2026-10-14 전에는 매주 월요일에 지난달 이름으로 지금 값을 덮어써 이름표가 한 달 밀렸다 — 마이그레이션 `20261014090000_fix_net_worth_snapshot_label_and_cash` 가 바로잡음 |
| 10분마다 (매시 5분부터) | `external-calendar` · 5분 | external-calendar-cron.service.ts | 다른 개인 앱의 일정 피드(`EXTERNAL_CALENDAR_URL`, 토큰)에서 보낼 할 일 전부를 받아 `EXTERNAL_CALENDAR_EMAIL` 사용자의 캘린더에 맞춘다 — 없으면 만들고(할 일 · 알림 켬), 바뀌면 고치고, 빠진 것은 소프트 삭제. 한 트랜잭션, 응답 모양이 하나라도 틀리면 아무것도 바꾸지 않고 실패로 마감. 연결 실패 · 시간 초과 · 받다가 끊긴 것은 30초 간격으로 두 번까지 다시 부른다. 받아 온 일정은 이 앱에서 고치거나 지울 수 없다. 세 값이 없으면(로컬 · 데모) 건너뜀 (ADR 0012) |
| 매월 1일 02:00 | `holiday-prefetch` · 5분 | holiday-cron.service.ts | 올해·내년 공휴일을 미리 캐싱(공공데이터포털 특일 정보 API) — 캘린더를 열 때 외부 호출이 없게 한다 |

> 작업별 실행 기록은 `job_run` 테이블(시작·종료·상태·요약·원본 에러)에, 사용자에게 보여줄 완료·실패는 `SystemLogService`를 통해 `/system-logs`(`/logs` 화면)에도 기록된다. 실행 기록이 실패로 마감되면 `/logs` 에 `예약 작업 실패: <작업>` 이 남는다.

## 프론트엔드 페이지

| 경로 | 상태 |
| --- | --- |
| /login | 구현 완료 |
| /dashboard | 구현 완료 |
| /transactions | 구현 완료 |
| /networth | 구현 완료 |
| /subscriptions | 구현 완료 |
| /calendar | 구현 완료 |
| /notifications | 구현 완료 |
| /security | 구현 완료 (보안 — 로그인 세션 · 보안 설정 · 최근 열람) |
| /settings | 구현 완료 |
| /codes | 구현 완료 |
| /credentials | 구현 완료 (백엔드 연동) |
| /files | 구현 완료 (Backblaze B2) |
| /logs | 구현 완료 (백엔드 연동) |

> 모든 페이지·공통 컴포넌트는 React Query(useApiQuery/useApiMutation) 기반. 인증(401 refresh)·마스터잠금(423 unlock)은 lib/api 래퍼가 처리.

## 코드 구조

코드 구조 규칙은 young-core `spec/structure.md` (2026-12-11 적용). 화면은 `api/` 함수와 `queries/` 훅만 부르고, 백엔드는 컨트롤러 → 서비스 → Prisma 한 방향이다. 지키는 검사는 `frontend/__tests__/structure.test.ts` · `backend/src/structure.spec.ts`, 포맷 · 린트는 Prettier · ESLint(`format:check` · `lint`, CI 에서 같이 돈다).

```text
frontend/
├── app/            # 화면 — api/ 함수 · queries/ 훅만 부른다 (lib/api 직접 import · fetch 금지)
├── components/     # 공통 요소 (CLAUDE.md 「프론트 공통 요소」)
├── api/            # 백엔드 호출 — paths.ts(경로 전체) · common.ts(Paginated · ImportResult) · <기능>.ts(응답 타입 + 호출 함수, 백엔드 폴더 이름을 camelCase 로 — recurringSchedule.ts 등) · auth.ts(로그인 링크 · 세션 · 로그아웃) · backup.ts(내보내기 · 가져오기)
├── queries/        # query.ts(useApiQuery(key, 호출 함수) · useApiMutation · useInvalidate) · keys.ts(쿼리 키)
└── lib/            # api.ts(기본 주소 · 토큰 · 401 refresh · 423 잠금 · 업로드 · 다운로드 — api/ 만 부른다) · vault · 화면 도우미(형식 · 라벨 · 메뉴 경로)
backend/src/<기능>/ # <기능>.module · controller · service.ts + 요청 DTO dto/ — 컨트롤러는 Prisma 를 import 하지 않는다
```

`queries/` 에 기능별 훅을 따로 두지 않고 `useApiQuery(키, 호출 함수)` 하나로 부른다 — 화면마다 조회 조건이 달라 기능별 훅이 호출 함수를 한 번 더 감쌀 뿐이라서다.

### 요청 하나 따라가기 — 구독 해지

1. 화면 [subscriptions/page.tsx](../frontend/app/(app)/subscriptions/page.tsx) `handleCancel` → 확인창 → `deleteSubscription(id)`
2. 호출 함수 [api/subscription.ts](../frontend/api/subscription.ts) `deleteSubscription` → 경로 [api/paths.ts](../frontend/api/paths.ts) `paths.subscriptions.one(id)` → [lib/api.ts](../frontend/lib/api.ts) 가 기본 주소 · access 토큰을 붙여 `DELETE /api/v1/subscriptions/:id`
3. 컨트롤러 [subscription.controller.ts](../backend/src/subscription/subscription.controller.ts) `@Delete(':id')` → [subscription.service.ts](../backend/src/subscription/subscription.service.ts) `remove`
4. 서비스가 내 구독인지 확인(`findOwned`)하고 `deleted_at` 을 채운다 (소프트 삭제 — 휴지통 정리 예약 작업이 나중에 지운다)
5. 성공하면 화면이 `qk.subscriptions.all` 을 무효화해 목록 · 합계를 다시 읽는다 ([queries/keys.ts](../frontend/queries/keys.ts))
