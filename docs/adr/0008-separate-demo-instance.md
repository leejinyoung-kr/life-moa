# 0008. 데모는 운영과 따로 띄운다 — 같은 클론 · 별도 compose 프로젝트 · 별도 DB/키/버킷 · 매일 초기화

- **상태**: 채택 (소급 기록)
- **결정일**: 2026-10-13 (근거 커밋 `0586278` — 계획서 「정해진 것」) · 구현 2026-10-14 (`b549ef2` · `00ae73d`) · 운영 시작 2026-10-15 (`e193f27`)
- **기록일**: 2026-10-18
- **결정 방식**: AI 제안을 그대로 채택 — 당시 대안 검토는 없었다

## 맥락

- 이 레포를 공개하면서(2026-10-15), 방문자가 로그인 없이 앱을 눌러 볼 방법이 필요했다.
- 운영 인스턴스에는 실제 계정 비밀번호 · 자산이 있다. 운영 로그인은 허용 목록(`ALLOWED_EMAILS`)으로 막혀 있다.

## 당시 결정

[공개 준비 계획](../archive/2026-10-13-public-release-plan.md) 에 남은 목표와 결정 (당시 기록, AI 작성):

- 목표: "[방문자]가 사이트에 바로 들어가 둘러보고(데모 계정), GitHub 를 브라우저로 훑어보는 상황에 맞춘다. 클론·실행까지는 가정하지 않는다." / "운영 데이터(실제 계정·자산)는 데모와 완전히 분리한다."
- 결정: "운영 인스턴스에 더미 계정을 넣지 않고, 별도 인스턴스로 띄운다"
- 데모 로그인: "`DEMO_MODE=true` 일 때만 열리는 로그인 경로. 운영 인스턴스에서는 라우트 자체가 없게 한다."
- 키: "`JWT_*` 세 개와 `CRYPTO_KEYS` 는 새로 만든 값(운영 키를 데모에 두지 않는다)"
- 파일: "초기화는 DB 행만 지우고 B2 파일은 남기므로, 버킷 수명 주기 규칙으로 정리한다"
- 처음 띄우기: "손으로 하지 않고 main push 의 배포 워크플로 'Deploy demo' 단계로 했다(패키지 토큰이 워크플로에만 있다)"
- 백업: "매일 초기화되는 샘플 데이터라 DB 백업을 볼륨에 남기지 않는다" — [docker-compose.demo.yml](../../docker-compose.demo.yml) 주석
- 플래그 파싱: "`z.coerce.boolean` 은 'false' 도 true 로 바꾸므로 문자열로 받아 정확히 'true' 만 켠다" — [env.ts](../../backend/src/config/env.ts) 주석

## 지금 코드에 남은 것

- [docker-compose.demo.yml](../../docker-compose.demo.yml) — 운영 compose 위에 덮는다. 프로젝트 `life-moa-demo`, 포트 3010 · 8010, DB `lifemoa_demo`, Tailscale 호스트 `lifemoa-demo`, 볼륨 이름 분리, env 파일 `backend/.env.demo`
- [backend/src/auth/demo-auth.controller.ts](../../backend/src/auth/demo-auth.controller.ts) — `POST /auth/demo`, `DEMO_MODE` 일 때만 등록
- [backend/src/common/demo.ts](../../backend/src/common/demo.ts) — 고정 사용자 `demo@life-moa.local`, `assertNotDemo`(계정 삭제 · 마스터 잠금 변경/해제 · 다른 기기 로그아웃 403), `storableIp`(방문자 IP 를 저장하지 않음, 2026-12-30 — [구현 노트](../implementation-notes.md))
- `backend/prisma/demo-reset.ts` — `DEMO_MODE` 가 아니면 거부, 전 테이블 비우고 시드 + 마스터 잠금 `demo1234`
- `env.ts` 의 `STORAGE_QUOTA_MB` — 사용자별 파일 한도(데모 50MB)
- 배포 워크플로 「Deploy demo」 — 홈서버에 `.env.demo` · `backend/.env.demo` 가 있을 때만, 운영 배포 뒤에. `check-env` → `migrate deploy` → `up -d` → (`nginx/` · `tailscale/` 이 바뀌었으면) 다시 만들기
- 2026-11-02 부터 데모도 운영과 같은 `nginx/default.conf` 로 사이드카 → nginx → frontend · backend 다 ([0010](0010-nginx-behind-tailscale-sidecar.md)). 데모 `backend/.env.demo` 도 `TRUST_PROXY=1`
- 매일 KST 04:00 초기화는 홈서버 **사용자 crontab** — 레포 밖이다 (절차는 런북 [demo-operations.md](../runbooks/demo-operations.md), 처음엔 계획서 「5단계 운영 절차」에 있었다)

## 지금 검토 — 대안 비교 *(AI 초안 · 본인이 읽고 고친다)*

| 대안 | 장점 | 단점 | 이 프로젝트에 대입하면 |
| --- | --- | --- | --- |
| 운영 인스턴스에 데모 계정 | 인스턴스 · 배포가 하나 | 운영 DB 에 남이 들어온다. 권한 버그 하나면 실제 데이터가 보인다. 허용 목록에 예외가 생긴다 | 계정 비밀번호를 보관하는 앱이라 위험이 가장 크다 |
| 화면 캡처 · 영상만 | 운영 부담이 없다 | 눌러 볼 수 없다 | 목표("사이트에 바로 들어가 둘러보고")와 맞지 않는다. README 캡처 4장은 같이 둔다 |
| **지금**: 같은 장비에 별도 인스턴스 + 매일 초기화 | 데이터 · 키 · 버킷 · 주소가 운영과 갈린다. 코드는 하나 | 같은 장비 · 같은 MariaDB 라 자원과 장애는 나눠 쓴다. 초기화 설정이 레포 밖에 있다 | 데모 방문자가 몇 명뿐이라 자원 문제는 작다 |

- **지금 보니 맞는 점 (초안)**
  - 데모 로그인 라우트가 운영에는 아예 없다 (부팅 로그 `Mapped` 에 안 나온다). 운영에서 데모 로그인으로 우회할 길이 없다.
  - 운영과 다른 키라, 데모 쪽이 털려도 운영 암호문 · 토큰에 닿지 않는다.
- **아쉬운 점 · 위험 (초안)**
  - 방문자 모두가 계정 하나를 같이 쓴다. 한 방문자가 넣은 내용이 다음 날 04시까지 다른 방문자에게 보인다.
  - 공개 범위에 따르는 남은 위험은 따로 관리한다.
  - 초기화 crontab 이 git 밖이라, 서버를 다시 세울 때 빠뜨리기 쉽다.
  - 실행 이미지에 `src` 가 없어 초기화 시드가 처음에 깨졌다 (`045cb5d`) — 로컬은 `src` 가 있어 통과했다. 로컬과 운영 이미지가 다르다는 것을 보여 준 사례다.

## 다시 정한다면 — 본인 작성

> *AI 초안 (2026-11-02, 본인 요청으로 AI 가 씀) — 본인 판단이 아니라 기록을 보고 쓴 것이다. 읽고 고치거나 지운다.*

**한 줄**: 같은 선택이다 — 운영 DB 에 남을 들이지 않는 것이 가장 중요하다. 다만 초기화 crontab 이 레포 밖에 있는 점은 고칠 만하다.

### 질문과 답

- **방문자마다 따로 데모 사용자를 만들어 주는 편이 나은가? 무엇이 더 복잡해지나?**
  방문자끼리 내용이 섞이지 않는 점은 낫다. 대신 방문자 식별(쿠키) · 사용자별 시드 복제 · 오래된 사용자 정리 · 사용자별 파일 한도(`STORAGE_QUOTA_MB` 는 이미 사용자별이다)가 늘어난다. 방문자가 몇 명뿐이고 하루 한 번 초기화되므로 지금 규모에서는 복잡함이 이득보다 크다고 보인다. 실제로 내용이 섞여 불편했다는 기록은 없다.
- **매일 초기화를 crontab 대신 앱의 `@Job` 으로 두면 무엇이 나아지나?**
  나아지는 것은 레포 안에 있어 서버를 다시 세울 때 빠뜨리지 않고, `job_run` · `/_meta` 에 실행 기록이 남는 점이다. 대가는 전 테이블을 비우는 코드가 운영 이미지에서도 도는 앱 프로세스 안에 들어가는 것이다. 지금 `demo-reset.ts` 는 `DEMO_MODE` 가 아니면 거부하니 `DEMO_MODE` 일 때만 등록하는 방식이면 안전하다. 그렇게 만들 때 생기는 비용은 확인하지 않았다.
- **`DEMO_MODE` 가 실수로 운영에 켜지면 무엇이 일어나나? 무엇이 그걸 막나?**
  `auth.module.ts` 가 `DemoAuthController` 를 등록해 `/auth/demo` 로그인이 열린다. 데모 고정 사용자가 쓰이고 계정 삭제 · 마스터 잠금 변경은 403 이다(`assertNotDemo`). 막는 것은 운영 compose 에 `DEMO_MODE` 가 없고(`docker-compose.yml` 에는 프런트용 `NEXT_PUBLIC_DEMO_MODE` 만 있다) 데모는 별도 env 파일(`backend/.env.demo`)을 쓰는 구조, 그리고 `env.ts` 가 정확히 `'true'` 문자열만 켜는 것이다. 켜졌을 때 운영 데이터가 데모 사용자에게 보이는지는 확인하지 않았다.

## 참고

- [공개 준비 계획](../archive/2026-10-13-public-release-plan.md) 「5. 데모 인스턴스」 · 「5단계 운영 절차」
- [architecture.md](../architecture.md) 「데모 인스턴스」
- [0003](0003-home-server-self-hosted-runner.md) · [0006](0006-shared-mariadb-per-app-user.md)
