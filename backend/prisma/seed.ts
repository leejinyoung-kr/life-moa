/**
 * 더미 데이터 시드 — 오케스트레이터.
 *
 * 도메인별 시드는 prisma/seeds/*.seed.ts 에 분리돼 있고, 여기서는 호출만 한다.
 * 새 더미 추가 시: seeds/ 에 파일 만들고 아래 SEEDS 배열에 한 줄 등록.
 *
 * 동작: user 전체(없으면 데모 1명 생성)에 대해 각 시드 함수를 순서대로 실행.
 *       각 시드는 자기 도메인 행을 지우고 다시 넣어 idempotent 하다.
 *
 * 실행: npx prisma db seed  (또는 npx tsx prisma/seed.ts)
 */
import { PrismaClient } from '@prisma/client';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { withKstDateTime } from '@leejinyoung-kr/core-db';
import 'dotenv/config';
import type { SeedFn } from './seeds/helpers';
import { seedTransactions } from './seeds/transactions.seed';
import { seedSavings } from './seeds/savings.seed';
import { seedInvestmentSummary } from './seeds/investment-summary.seed';
import { seedSubscriptions } from './seeds/subscriptions.seed';
import { seedNetWorthSnapshots } from './seeds/net-worth-snapshot.seed';
import { seedSettings } from './seeds/settings.seed';
import { seedNotifications } from './seeds/notifications.seed';
import { seedSecurity } from './seeds/security.seed';
import { seedCategories } from './seeds/categories.seed';
import { seedCredentials } from './seeds/credentials.seed';
import { seedSystemLogs } from './seeds/system-log.seed';
import { seedCalendarEvents } from './seeds/calendar.seed';
import { seedFavorites } from './seeds/favorites.seed';

// 시각 컬럼은 KST 벽시계로 쓴다 (infra ADR 0008) — 앱과 같은 감싸기
const adapter = withKstDateTime(new PrismaMariaDb(process.env.DATABASE_URL!));
const prisma = new PrismaClient({ adapter });

// 등록된 도메인 시드 (실행 순서 = 배열 순서). 도메인 늘면 여기에 추가.
// 예적금은 수입/지출보다 먼저 — 자산이동(transfer) 거래가 대상(target) 행을 이름으로 조회해 연동하므로 순서 필요
// 순자산 스냅샷은 수입/지출 뒤 — 월말 현금을 시드된 거래로 계산한다
const SEEDS: { name: string; run: SeedFn }[] = [
  { name: '예적금', run: seedSavings },
  { name: '투자 합계', run: seedInvestmentSummary },
  { name: '수입/지출', run: seedTransactions },
  { name: '순자산 스냅샷', run: seedNetWorthSnapshots },
  { name: '즐겨찾기', run: seedFavorites },
  { name: '구독', run: seedSubscriptions },
  { name: '캘린더', run: seedCalendarEvents },
  { name: '설정', run: seedSettings },
  { name: '알림', run: seedNotifications },
  { name: '계정보관함', run: seedCredentials },
  { name: '보안', run: seedSecurity },
  { name: '카테고리', run: seedCategories },
  { name: '시스템 로그', run: seedSystemLogs },
];

// user 가 한 명도 없으면 데모 계정 생성 (로그인 전에도 시드 가능하도록)
async function ensureUsers() {
  const users = await prisma.user.findMany({ select: { id: true, email: true } });
  if (users.length > 0) return users;
  const demo = await prisma.user.create({
    data: { google_id: 'demo-google-id', email: 'demo@life-moa.local', name: '데모 사용자' },
    select: { id: true, email: true },
  });
  console.log(`데모 사용자 생성: ${demo.email} (#${demo.id})`);
  return [demo];
}

// 샘플을 넣어도 되는 DB 인지 — 시드는 사용자 전원의 도메인 행을 지우고 샘플로 바꾼다.
// 운영 컨테이너(NODE_ENV=production, 데모 제외)와 홈서버 DB 포트(2xxxx, 루트 CLAUDE.md 「DB 호스트 포트 구간」)로는 돌지 않게 한다
function assertSeedTarget() {
  const demo = process.env.DEMO_MODE === 'true';
  if (process.env.NODE_ENV === 'production' && !demo) {
    throw new Error('운영(NODE_ENV=production)에서는 시드를 돌리지 않습니다 — 실제 데이터가 샘플로 바뀝니다.');
  }
  const port = (() => {
    try {
      return new URL(process.env.DATABASE_URL ?? '').port;
    } catch {
      return '';
    }
  })();
  if (/^2\d{4}$/.test(port) && !demo) {
    throw new Error(`홈서버 DB 포트(${port})로는 시드를 돌리지 않습니다 — 로컬 DB(1xxxx)에서만 돌리세요.`);
  }
}

async function main() {
  assertSeedTarget();
  const users = await ensureUsers();
  console.log(`시드 대상 사용자 ${users.length}명 · 도메인 ${SEEDS.length}종`);

  for (const u of users) {
    // 순차 실행 — 수입/지출 시드가 예적금 행을 이름으로 조회해 연동하므로 배열 순서가 곧 의존 순서
    const counts: number[] = [];
    for (const s of SEEDS) {
      counts.push(await s.run(prisma, u.id));
    }
    const detail = SEEDS.map((s, i) => `${s.name} ${counts[i]}`).join(' · ');
    console.log(`  ✓ user#${u.id}: ${detail}`);
  }
  console.log('완료.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
