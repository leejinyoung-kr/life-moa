import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

// 받아 온 일정의 source 값 — 받아 오는 곳이 하나라 고정
export const EXTERNAL_SOURCE = 'external';
// 내놓는 쪽이 기다려 주는 최대 시간 — 홈서버 컨테이너끼리라 오래 걸릴 일이 없다
const TIMEOUT_MS = 15_000;
// 연결이 안 되면 30초 뒤 다시, 두 번까지 — 내놓는 쪽이 배포로 다시 켜지는 동안(30초 안팎)을 넘긴다.
// 다 실패해도 2분 안쪽이라 예약 작업 lease(5분) · 다음 회차(10분)와 겹치지 않는다
const RETRY_DELAY_MS = 30_000;
const RETRY_MAX = 2;
// calendar_event 칸 길이 (schema.prisma)
const TITLE_MAX = 200;
const MEMO_MAX = 300;
const ID_MAX = 100;
// 연도는 MariaDB DATE 범위 안의 현실적인 값만 — 넘치면 넣다가 매 회차 실패한다
const DATE = /^(19|20)\d{2}-\d{2}-\d{2}$/;
// id 는 공백 없는 글자만 — DB 비교가 끝 공백을 무시해(PAD SPACE) 'x' 와 'x ' 가 부딪힌다
const ID = /^[A-Za-z0-9._:-]+$/;

// id 비교 열쇠 — DB 정렬 규칙(utf8mb4_unicode_ci)이 대소문자를 같게 보므로 코드도 같게 본다
const key = (id: string) => id.toLowerCase();

// 받아 온 일정 하나 — date 는 시각 없는 한국 날짜 'YYYY-MM-DD', done 은 받아 온 곳에서 끝냈는지
export interface ExternalItem {
  id: string;
  date: string;
  title: string;
  memo: string | null;
  done: boolean;
}

// 한 번 맞춘 결과 건수
export interface ExternalSyncResult {
  received: number;
  created: number;
  updated: number;
  removed: number;
}

// 글자(코드 포인트) 수로 자른다 — 넘치면 끝을 「…」 로
function cut(s: string, max: number): string {
  const chars = Array.from(s);
  return chars.length <= max ? s : chars.slice(0, max - 1).join('') + '…';
}

// 있는 날짜인가 — 2027-02-30 같은 것을 막는다
function realDate(s: string): boolean {
  return DATE.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
}

// 연결 실패 까닭 한 줄 — fetch 는 진짜 원인(ECONNREFUSED 등)을 cause 에 넣는다
function reason(e: unknown): string {
  const err = e as Error;
  return err.cause instanceof Error ? err.cause.message : err.message;
}

// 응답 모양 확인 — 하나라도 틀리면 전체를 버린다(일부만 받은 목록으로 지우면 안 되니까)
export function parseFeed(body: unknown): ExternalItem[] {
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) throw new Error('외부 일정 응답에 items 가 없음');
  const seen = new Set<string>();
  return items.map((raw: unknown, i) => {
    const it = raw as Record<string, unknown> | null;
    const ok =
      it !== null &&
      typeof it === 'object' &&
      typeof it.id === 'string' &&
      ID.test(it.id) &&
      it.id.length <= ID_MAX &&
      typeof it.date === 'string' &&
      realDate(it.date) &&
      typeof it.title === 'string' &&
      it.title.trim().length > 0 &&
      (it.memo === null ||
        it.memo === undefined ||
        typeof it.memo === 'string') &&
      // done 이 없는 옛 모양도 받는다 — 보내는 쪽보다 먼저 배포되므로
      (it.done === undefined || typeof it.done === 'boolean');
    if (!ok) throw new Error(`외부 일정 응답 ${i + 1}번째 모양이 다름`);
    const id = it.id as string;
    if (seen.has(key(id))) throw new Error(`외부 일정 id 가 겹침: ${id}`);
    seen.add(key(id));
    const memo = typeof it.memo === 'string' && it.memo ? it.memo : null;
    return {
      id,
      date: it.date as string,
      title: cut((it.title as string).trim(), TITLE_MAX),
      memo: memo === null ? null : cut(memo, MEMO_MAX),
      done: it.done === true,
    };
  });
}

// 외부 일정 받아 오기 (ADR 0012) — 다른 앱이 내놓는 일정 목록 전부를 받아 한 사용자의 캘린더에 맞춘다.
// 없으면 만들고, 바뀌었으면 고치고, 목록에서 빠진 것은 지운다(휴지통). 받아 온 일정은 알림을 켠 「할 일」 로 넣는다 — 완료는 지우지 않고 done 으로 남긴다
@Injectable()
export class ExternalCalendarService {
  private readonly logger = new Logger(ExternalCalendarService.name);

  constructor(private prisma: PrismaService) {}

  // 주소 · 토큰 · 사용자가 다 있을 때만 받는다 — 로컬 · 데모는 꺼짐
  get enabled(): boolean {
    return !!(
      env.EXTERNAL_CALENDAR_URL &&
      env.EXTERNAL_CALENDAR_TOKEN &&
      env.EXTERNAL_CALENDAR_EMAIL
    );
  }

  // 목록을 받아 맞춘다 — 받기 · 모양 확인이 실패하면 아무것도 바꾸지 않고 던진다
  async sync(): Promise<ExternalSyncResult> {
    const user = await this.prisma.user.findUnique({
      where: { email: env.EXTERNAL_CALENDAR_EMAIL },
      select: { id: true },
    });
    if (!user) throw new Error('EXTERNAL_CALENDAR_EMAIL 사용자가 없음');

    const items = parseFeed(JSON.parse(await this.request()));

    // 지운 것까지 — 다시 나타나면 같은 행을 되살린다(유니크 키를 지운 행이 쥐고 있다)
    const rows = await this.prisma.calendarEvent.findMany({
      where: { user_id: user.id, source: EXTERNAL_SOURCE },
    });
    const byId = new Map(rows.map((r) => [key(r.external_id ?? ''), r]));
    const ops: Prisma.PrismaPromise<unknown>[] = [];
    let created = 0;
    let updated = 0;

    for (const it of items) {
      const date = new Date(`${it.date}T00:00:00Z`);
      const row = byId.get(key(it.id));
      if (!row) {
        created++;
        ops.push(
          this.prisma.calendarEvent.create({
            data: {
              user_id: user.id,
              source: EXTERNAL_SOURCE,
              external_id: it.id,
              type: 'task',
              notify: true,
              date,
              title: it.title,
              memo: it.memo,
              done: it.done,
            },
          }),
        );
        continue;
      }
      const same =
        row.deleted_at === null &&
        row.date.getTime() === date.getTime() &&
        row.title === it.title &&
        row.memo === it.memo &&
        row.done === it.done;
      if (same) continue;
      updated++;
      ops.push(
        this.prisma.calendarEvent.update({
          where: { id: row.id },
          data: {
            date,
            title: it.title,
            memo: it.memo,
            done: it.done,
            deleted_at: null,
          },
        }),
      );
    }

    const keep = new Set(items.map((it) => key(it.id)));
    const gone = rows.filter(
      (r) => r.deleted_at === null && !keep.has(key(r.external_id ?? '')),
    );
    if (gone.length)
      ops.push(
        this.prisma.calendarEvent.updateMany({
          where: { id: { in: gone.map((r) => r.id) } },
          data: { deleted_at: new Date() },
        }),
      );

    // 한 트랜잭션 — 중간에 실패하면 이번 회차는 통째로 없던 일
    if (ops.length) await this.prisma.$transaction(ops);
    return { received: items.length, created, updated, removed: gone.length };
  }

  // 목록 본문을 받는다 — 연결 실패 · 시간 초과 · 받다가 끊긴 것만 다시 부른다. 실패 상태로 온 응답은 바로 던진다(토큰 · 주소 문제는 다시 불러도 같다)
  private async request(): Promise<string> {
    for (let retry = 0; ; retry++) {
      let res: Response;
      try {
        res = await fetch(env.EXTERNAL_CALENDAR_URL!, {
          headers: { authorization: `Bearer ${env.EXTERNAL_CALENDAR_TOKEN}` },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (res.ok) return await res.text();
      } catch (e) {
        if (retry >= RETRY_MAX) throw e;
        this.logger.warn(
          `외부 일정 연결 실패(${reason(e)}) — ${RETRY_DELAY_MS / 1000}초 뒤 다시 시도 (${retry + 1}/${RETRY_MAX})`,
        );
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
        continue;
      }
      throw new Error(`외부 일정 응답 ${res.status}`);
    }
  }
}
