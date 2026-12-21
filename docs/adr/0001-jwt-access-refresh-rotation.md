# 0001. 로그인 유지는 서버 세션 대신 JWT — access 15분 + refresh 회전 · 폐기

- **상태**: 채택 (소급 기록)
- **결정일**: 2026-06-01 (근거 커밋 `c55f14c`)
- **기록일**: 2026-10-18
- **결정 방식**: AI 제안을 그대로 채택 — 당시 대안 검토는 없었다. JWT 가 익숙해서 그대로 받아들였다 (2026-10-30 본인 설명, 아래 「당시 결정」)

## 맥락

- 사용자는 1명이다. 로그인은 Google OAuth(2026-06-01)와 이메일 인증코드(2026-06-15 `2bcc86d`) 두 가지이고, 허용 목록(`ALLOWED_EMAILS`, 2026-06-08 `af1eaaf`) 밖은 거부한다.
- 브라우저(PC · 휴대폰 PWA)가 API 를 부른다. 로그인 상태를 무엇으로 유지할지 정해야 했다.

## 당시 결정

첫 커밋 `c55f14c` 은 "Google OAuth 2.0 + JWT 인증 모듈 추가" 라고만 적었다. **세션 대신 JWT 를 고른 이유는 기록에 남은 것이 없다.** 본인 설명(2026-10-30): 회사 일과 개인 공부에서 주로 JWT 를 써서 익숙했다. 세션과 비교해 고른 것은 아니다.

그 뒤 모양이 여러 번 바뀌었다.

| 날짜 | 커밋 | 바뀐 것 |
| --- | --- | --- |
| 06-01 | `c55f14c` | JWT 발급 시작 |
| 06-05 | `70878ff` | access(15분, Bearer) + refresh(7일, httpOnly 쿠키)로 나눔. 쿠키는 "dev Lax / prod None;Secure". "스키마 변경 없음(stateless refresh)" |
| 06-10 | `e138f73` | refresh 화이트리스트(`RefreshToken`, jti) · 회전 · 로그아웃/세션 차단 때 폐기. access 를 localStorage 대신 메모리에 |
| 07-17 | `73e2b5f` | 전략 · 가드 · 데코레이터를 코어 `core-auth` 로 옮김 |
| 09-18 | `f9dcdfd` | 토큰 `type` 검사 — refresh · 보관함 토큰이 access 로 통과하던 것을 막음 |
| 09-19 | `24ebc80` | 용도별 시크릿 3개 분리, access `iss`/`aud` 검증, HS256 고정 |
| 10-09 | `487811a` | refresh 쿠키를 `SameSite=Lax` 로 (CSRF) |
| 10-09 | `f19de49` · `b46bce5` | 쿠키 이름 앱 접두사, `email_verified` 확인 · OAuth `state` 쿠키 |

당시 기록(AI 작성)에 남은 이유는 세부 설정에 대한 것뿐이다.

- "Access 짧게(자주 갱신), Refresh 는 설정(session_expiry)에 따라 가변" — `backend/src/auth/auth.service.ts` 주석
- "refresh 전용 시크릿 — access 와 분리해 refresh 토큰이 보호 API 에서 절대 검증되지 않게 한다" — `auth.service.ts` 주석
- "외부 사이트에서 /auth/refresh·/logout 을 부르는 CSRF 는 막힌다" — `auth.controller.ts` 주석 · `487811a`
- "시크릿을 실수로 공유해도 다른 앱 토큰이 통과하지 않는다" (`iss`/`aud` 고정) — young-core `spec/auth.md` (비공개)

## 지금 코드에 남은 것

- [backend/src/auth/auth.service.ts](../../backend/src/auth/auth.service.ts) — `ACCESS_TTL = '15m'`, refresh 수명은 사용자 설정 `session_expiry`(12h · 1d · 7d · `none` = 3650일), `issueTokens` · `refresh`(회전) · `logout`(jti 폐기)
- [backend/src/auth/auth.controller.ts](../../backend/src/auth/auth.controller.ts) — `ll_refresh_token`(httpOnly · `SameSite=Lax` · 운영 `Secure` · `path=/`), JS 가 읽는 힌트 쿠키 `ll_has_session`
- [backend/src/auth/jwt.constants.ts](../../backend/src/auth/jwt.constants.ts) — `iss`/`aud` = `life-moa` (데모는 `life-moa-demo`, 2026-12-04)
- [backend/src/config/env.ts](../../backend/src/config/env.ts) — `JWT_SECRET` · `JWT_REFRESH_SECRET` · `JWT_VAULT_SECRET` 32자 이상, 서로 달라야 부팅
- `backend/prisma/schema.prisma` — `RefreshToken`(jti · `session_id` · `revoked_at`), `LoginSession`
- [frontend/lib/api.ts](../../frontend/lib/api.ts) — access 는 모듈 변수(메모리), 401 이면 `/auth/refresh` 한 번 → 재요청, 새로고침은 `ensureSession`

## 지금 검토 — 대안 비교 *(AI 초안 · 본인이 읽고 고친다)*

| 대안 | 장점 | 단점 | 이 프로젝트에 대입하면 |
| --- | --- | --- | --- |
| 서버 세션 + 세션 쿠키 (DB 저장) | 끊으면 즉시 끊긴다. 부품이 적다 | 요청마다 저장소 조회. 쿠키 인증이라 CSRF 대책이 모든 쓰기 요청에 필요 | 사용자 1명 · 서버 1대라 조회 부담은 없다. 이미 `login_session` · `refresh_token` 테이블이 있어 서버 상태를 갖고 있다 |
| **지금**: access JWT(Bearer, 메모리) + refresh(httpOnly 쿠키, DB 화이트리스트, 회전) | access 검증에 DB 조회가 없다. access 가 쿠키가 아니라 CSRF 대상이 refresh · logout 둘로 줄어든다. 기기별로 끊을 수 있다 | 부품이 많다(시크릿 3개 · `type` · `iss`/`aud` · 회전 · 쿠키 속성). 실제로 `type` 미검사(09-18) · `SameSite=None`(10-09)에서 구멍이 났다. 세션을 끊어도 access 는 최대 15분 산다 | 보안 이벤트(새 기기 알림 · 세션 차단)는 있지만 15분 공백이 문제 될 만한 규모는 아니다 |
| 긴 access JWT 하나 (localStorage) | 가장 단순 | 탈취되면 만료까지 못 끊는다. XSS 로 바로 읽힌다 | 계정 비밀번호를 담는 앱이라 맞지 않는다 |

- **지금 보니 맞는 점 (초안)**
  - 보관함 잠금 해제를 별도 토큰(`JWT_VAULT_SECRET`, `type: 'vault'`)으로 두는 구조와 같은 틀이다.
  - refresh 는 httpOnly 라 XSS 로 읽히지 않고, access 는 메모리에만 있어 새로고침하면 사라진다.
- **아쉬운 점 · 위험 (초안)**
  - refresh 를 DB 에서 조회하므로 "stateless" 는 access 에만 맞는 말이다. 이 규모에선 서버 세션이 더 단순했을 수 있다.
  - ~~회전이 compare-and-swap 이 아니다~~ → **2026-10-18 고침.** 원래는 `refresh()` 가 `findUnique` 로 `revoked_at` 을 본 뒤 `update({ where: { id } })` 로 폐기해서, 같은 토큰으로 동시에 두 번 부르면 둘 다 새 토큰을 받았다. 지금은 `updateMany({ where: { id, revoked_at: null } })` 로 1행을 바꾼 요청만 새 토큰을 받는다 (같은 레포의 아웃박스 · `job_run` CAS 와 같은 방식 — [0007](0007-transactional-outbox-and-job-run-cas.md)). 진 요청은 401 이라, 프론트 `tryRefresh` 가 탭 여러 개의 동시 갱신에서 진 탭이 0.5초 뒤 새 쿠키로 한 번 더 시도한다.
  - ~~폐기된 토큰이 다시 와도 401 만 돌려준다(재사용 감지 없음). 탈취된 토큰을 공격자가 먼저 쓰면 진짜 사용자만 튕기고 공격자 쪽은 이어진다. 재사용이면 그 세션 토큰을 전부 끊는 방법이 있지만, 위 동시 갱신과 구분하기 어려워 넣지 않았다.~~
  - ~~이미 폐기된 jti 가 다시 들어와도(재사용) 그 세션을 통째로 끊지 않는다 — 탈취 감지가 없다.~~ → 두 줄 모두 **2026-11-18 고침** — 아래 「변경 — 재사용 허용 15초 · 감지」.
  - ~~탭 두 개가 동시에 refresh 하면 늦은 쪽이 폐기된 쿠키를 보내 로그아웃될 수 있다. `70878ff` 의 "동시 refresh 중복 방지" 는 한 탭 안에서만이다 (확인 필요).~~ → **2026-10-18 고침** (`647af17`, 위 CAS 와 같은 커밋). 진 탭은 401 을 받으면 0.5초 뒤 이긴 탭이 받은 새 쿠키로 한 번 더 시도한다 — `frontend/lib/api.ts` `tryRefresh`.
  - `session_expiry = none` 이면 refresh 가 10년 산다.

## 다시 정한다면 — 본인 작성

> *AI 초안 (2026-11-02, 본인 요청으로 AI 가 씀) — 본인 판단이 아니라 기록을 보고 쓴 것이다. 읽고 고치거나 지운다.*

**한 줄**: 이 규모만 보면 서버 세션이 더 단순했다. 다만 다른 개인 앱(비공개)을 같은 날 서버 세션으로 바꿨고 이 앱은 두 방식을 비교하려고 일부러 JWT 로 남겼으니, 지금 바꿀 이유는 없다. 당시 JWT 를 고른 이유는 기록에 없다(익숙해서라는 본인 설명뿐).

### 질문과 답

- **사용자 1명 · 서버 1대에서 "DB 조회 없는 access 검증" 이 실제로 얻는 게 있나?**
  거의 없다. 서버 세션이어도 요청마다 DB 한 번을 더 조회할 뿐이고, 사용자 1명이면 그 부담을 잰 적도 없다. 게다가 refresh 는 이미 DB(`refresh_token` · `login_session`)에서 조회하니 서버 상태를 갖고 있다. 얻는 것은 성능이 아니라 access 가 쿠키가 아니라서 CSRF 대상이 refresh · logout 둘로 줄어든다는 점이다. 실제 응답 시간 차이는 확인하지 않았다.
- **세션을 끊었는데 access 가 15분 살아 있는 것을 받아들일 수 있나?**
  이 앱에서는 받아들일 만하다고 보인다. `auth.service.ts` 의 `ACCESS_TTL = '15m'` 이고, 세션을 차단하면 refresh 가 폐기돼 15분 뒤에는 이어지지 않는다. 사용자가 1명이고 접속이 허용 이메일로 제한돼, 15분 공백을 악용할 상대를 상정하기 어렵다. 다만 이 앱이 막으려는 위협을 적은 문서가 없어서, 어디까지 받아들일지는 본인이 정할 일이다.
- **refresh 회전을 조건부 UPDATE(CAS)로 바꾸고 재사용 감지를 넣을까?**
  CAS 는 이미 됐다 — `auth.service.ts` 의 `refresh` 가 `refreshToken.updateMany` 로 1행을 바꾼 요청에만 새 토큰을 준다(2026-10-18). 재사용 감지는 넣지 않았다. 탭 여러 개의 동시 갱신에서 진 요청도 "폐기된 토큰 재사용" 으로 보여 구분하기 어렵기 때문이다. 넣으려면 짧은 유예 시간을 둬야 하고, 사용자 1명 규모에서 그 복잡함이 값어치가 있는지는 판단이 필요하다.
  → 2026-11-18 유예 시간 15초로 넣었다 (아래).

## 변경 — 재사용 허용 15초 · 감지 (2026-11-18)

- **결정 방식**: AI 가 방식을 제안했고, 사용자가 진행 여부와 허용 시간(15초)을 정했다. 사용자가 "보안 쪽에 이상 없어?" 라고 물은 뒤 정했다
- **계기**: 2026-11-17 19:24 폰에서 강제 로그아웃. 그날 저녁 폰 접속이 10초 넘게 걸렸고(사이드카 앞 구간), refresh 응답이 폰에 닿지 못한 것으로 보인다. 서버는 이미 회전해 옛 토큰을 폐기했는데 폰에는 새 쿠키가 없어 다음 갱신이 401 이 됐다. 원인 구간을 가르려는 측정 기록은 infra README 「Funnel 측정 기록」
- **바뀐 것** (`auth.service.ts` `refresh` · `rotate` · `reuseRotated` · `revokeForReuse`, 마이그레이션 `20261118090000_add_refresh_reuse_grace`)
  - 회전할 때 옛 행에 받은 새 토큰 jti 를 남긴다(`refresh_token.replaced_by`). 로그아웃 · 세션 끊기로 폐기된 행은 비어 있어 회전과 구분된다
  - 회전으로 폐기된 옛 토큰이 **15초 안**에 오면, 그 새 토큰이 아직 살아 있을 때 **같은 jti 로 다시 서명**해 준다. 새 행을 만들지 않으니 토큰 가지가 늘지 않는다. 보안 화면 「최근 열람」에 `refresh_grace` 로 남는다
  - **15초가 지나** 오면 탈취로 보고 그 세션(로그인 기기 · 그 세션 refresh 토큰 전부 · 푸시 구독)을 끊고 401. `refresh_reuse` 로 남고, 경고 알림 + 푸시(보안 화면으로)를 보낸다 — 끊긴 기기의 구독은 지운 뒤라 다른 기기로 간다. 알림이 실패해도 401 은 그대로
  - 동시 갱신에서 진 요청은 이제 401 대신 이긴 요청의 새 토큰을 받는다. 프론트 `tryRefresh` 의 0.5초 뒤 재시도는 그대로 둔다(뒤로 맞춤)
  - 프론트 `tryRefresh` 는 네트워크 오류 · 5xx 에서도 1초 뒤 한 번 더 시도한다 — 응답이 끊긴 경우 15초 안에 옛 쿠키로 다시 와서 이어진다
- **남는 위험**
  - 탈취한 옛 토큰을 15초 안에 쓰면 진짜 사용자와 같은 새 토큰을 받는다. 다만 둘 중 한쪽이 다음에 회전하면 다른 쪽 토큰은 15초 뒤 재사용이 되어 세션이 통째로 끊긴다 — 몰래 이어 쓰지는 못한다
  - 응답이 15초 넘게 늦게 끊기면(폰이 그만큼 기다렸다가 실패) 여전히 로그아웃되고, 이제는 그 기기 세션까지 끊긴다. 다시 로그인하면 새 세션이라 다른 기기가 있으면 「새 기기에서 로그인」 알림이 간다
  - 앱을 열자마자 화면을 끄거나 다른 앱으로 넘어가 refresh 응답을 못 받고, 15초 뒤에 다시 열면 로그아웃된다 — 프론트 재시도로도 못 살린다. 허용 시간을 1분으로 늘리는 안도 AI 가 냈지만, 사용자는 프론트 재시도 · 알림 두 가지만 진행하게 해 15초 그대로다 (2026-11-18)

## 참고

- [api.md](../api.md) 인증 절 · [core-libraries.md](../core-libraries.md) `core-auth`
- 커밋 `70878ff` · `e138f73` · `f9dcdfd` · `24ebc80` · `487811a`
- [0007](0007-transactional-outbox-and-job-run-cas.md) — compare-and-swap 을 쓰는 곳
