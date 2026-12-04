# syntax=docker/dockerfile:1
FROM node:26-alpine AS base
# Node 25 부터 corepack 이 Node 이미지에 들어 있지 않아 따로 설치한다 (버전 고정)
RUN npm install -g corepack@0.36.0 && corepack enable
WORKDIR /app

FROM base AS deps
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
# 패키지 토큰은 설치가 끝나면 같은 RUN 안에서 지운다 — 남겨 두면 deps 이후 단계 레이어 · 빌드 캐시에 토큰이 남는다
# (runtime 은 base 에서 새로 시작해 원래도 들어가지 않는다)
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    --mount=type=secret,id=npm_read_token \
    pnpm config set "//npm.pkg.github.com/:_authToken" "$(cat /run/secrets/npm_read_token)" \
    && pnpm install --frozen-lockfile \
    && pnpm config delete "//npm.pkg.github.com/:_authToken"

FROM deps AS prepare
COPY backend ./backend
RUN pnpm --filter backend exec prisma generate

# 테스트는 배포 워크플로의 GitHub 검사 잡(ci.yml)이 먼저 통과시킨다 — 이미지에서는 빌드만 한다 (infra ADR 0009)
FROM prepare AS build
RUN pnpm --filter backend run build

FROM base AS runtime
ENV NODE_ENV=production
ENV TZ=Asia/Seoul
# DB 백업 크론(mysqldump)용 + 컨테이너 타임존(KST) 적용용
RUN apk add --no-cache mariadb-client tzdata \
    && cp /usr/share/zoneinfo/$TZ /etc/localtime \
    && echo $TZ > /etc/timezone
# 앱이 쓰는 곳은 백업 폴더뿐이라 그 폴더만 app 소유로 두고, 나머지(node_modules·dist)는 root 소유 읽기 전용.
# COPY 앞에 두어 캐시되게 한다 — COPY 뒤에서 chown -R /app 을 하면 node_modules 전체가 새 레이어로
# 다시 쓰여 홈서버 배포가 매번 10분 넘게 늘었다 (2026-10-13)
RUN addgroup -S app && adduser -S app -G app \
    && mkdir -p /app/backend/backups \
    && chown app:app /app/backend/backups
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/backend/node_modules ./backend/node_modules
COPY --from=build /app/backend/package.json ./backend/package.json
COPY --from=build /app/backend/prisma.config.ts ./backend/prisma.config.ts
COPY --from=build /app/backend/dist ./backend/dist
COPY --from=build /app/backend/prisma ./backend/prisma
# 데모 매일 초기화(prisma/demo-reset.ts → seed.ts)가 tsx 로 시드를 돌리는데, 시드가 src/crypto(암호화 문맥 · 키 설정)를 import 한다
COPY --from=build /app/backend/src ./backend/src
USER app

# 빌드된 커밋 — /_meta 가 "지금 도는 것이 어느 코드인지" 보여준다.
# 맨 끝에 두어 커밋이 바뀌어도 앞 레이어 캐시가 깨지지 않게 한다
ARG GIT_COMMIT=
ENV GIT_COMMIT=$GIT_COMMIT

WORKDIR /app/backend
EXPOSE 8000
CMD ["node", "dist/main"]
