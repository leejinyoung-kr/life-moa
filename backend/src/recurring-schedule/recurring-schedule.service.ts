import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RecurringSchedule } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { addDays, kstToday } from '@leejinyoung-kr/core-time';
import {
  isDayMark,
  markOf,
  occurrences,
  toDateStr,
  type RRule,
} from '../transaction/recurring.util';

// 다음 실행일을 찾을 때 훑는 회차 수 상한 — 오래 쉰 평일 매일 규칙도 끝나게 하는 안전장치
const NEXT_RUN_SCAN_MAX = 20_000;
import { CreateRecurringScheduleDto } from './dto/create-recurring-schedule.dto';
import { QueryRecurringScheduleDto } from './dto/query-recurring-schedule.dto';
import { UpdateRecurringScheduleDto } from './dto/update-recurring-schedule.dto';

@Injectable()
export class RecurringScheduleService {
  constructor(private prisma: PrismaService) {}

  // 엔티티 → 프론트 응답 DTO. nextRunDate는 처리 기준선(last_period) 다음 회차 — 목록에 "다음 실행일" 표시용
  private toDto(s: RecurringSchedule) {
    const rule = s.rule as unknown as RRule;
    let nextRunDate: string | null = null;
    if (s.active && rule?.cycle) {
      const mark = markOf(s.last_period);
      let scanned = 0;
      for (const occ of occurrences(s.start_date, rule)) {
        if (++scanned > NEXT_RUN_SCAN_MAX) break;
        if (mark && occ.date <= mark) continue;
        nextRunDate = toDateStr(occ.date);
        break;
      }
    }
    return {
      id: s.id,
      kind: s.kind,
      rule: s.rule,
      startDate: s.start_date.toISOString().slice(0, 10),
      lastPeriod: s.last_period,
      active: s.active,
      nextRunDate,
      txType: s.tx_type,
      title: s.title,
      category: s.category,
      amount: s.amount ? s.amount.toNumber() : null,
      payMethod: s.pay_method,
      memo: s.memo,
      targetType: s.target_type,
      targetId: s.target_id,
    };
  }

  // 반복 규칙 검증 — 저장 전에 주기별 필수 칸 · 범위를 본다. 잘못된 규칙이 저장되면 목록 · 예약 작업이 그 행에서 실패한다
  private validate(dto: { rule?: Record<string, unknown> }) {
    const rule = dto.rule;
    if (!rule?.cycle)
      throw new BadRequestException('반복 규칙(주기)이 필요합니다.');
    const { cycle, day, month, weekendAdjust } = rule;
    const intIn = (v: unknown, min: number, max: number) =>
      Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
    const bad = (msg: string) => new BadRequestException(msg);
    if (!['daily', 'weekly', 'monthly', 'yearly'].includes(cycle as string))
      throw bad('반복 주기는 daily · weekly · monthly · yearly 중 하나입니다.');
    if (cycle === 'weekly' && !intIn(day, 0, 6))
      throw bad('매주 규칙은 요일(0 ~ 6)이 필요합니다.');
    if (
      (cycle === 'monthly' || cycle === 'yearly') &&
      day !== undefined &&
      !intIn(day, 1, 31)
    )
      throw bad('날짜는 1 ~ 31 이어야 합니다.');
    if (cycle === 'yearly' && month !== undefined && !intIn(month, 1, 12))
      throw bad('월은 1 ~ 12 이어야 합니다.');
    if (
      weekendAdjust !== undefined &&
      !['none', 'before', 'after'].includes(weekendAdjust as string)
    )
      throw bad('주말 보정은 none · before · after 중 하나입니다.');
  }

  // 자동이체 설정 목록 — kind 지정 시 해당 종류만
  async findAll(userId: number, query: QueryRecurringScheduleDto) {
    const rows = await this.prisma.recurringSchedule.findMany({
      where: { user_id: userId, deleted_at: null, kind: query.kind },
      orderBy: { created_at: 'desc' },
    });
    return rows.map((r) => this.toDto(r));
  }

  // 자동이체 설정 추가 — 거래는 등록 시점에 생성하지 않고, 크론이 규칙에 따라 순수 생성만 한다
  async create(userId: number, dto: CreateRecurringScheduleDto) {
    this.validate(dto);
    const hasTarget = dto.targetType != null && dto.targetId != null;

    const created = await this.prisma.recurringSchedule.create({
      data: {
        user_id: userId,
        kind: dto.kind,
        rule: dto.rule as Prisma.InputJsonValue,
        start_date: new Date(dto.startDate),
        active: dto.active ?? true,
        tx_type: dto.kind === 'transaction' ? dto.txType : null,
        title: dto.kind === 'transaction' ? dto.title : null,
        category: dto.kind === 'transaction' ? dto.category : null,
        amount:
          dto.kind === 'transaction' && dto.amount !== undefined
            ? new Prisma.Decimal(dto.amount)
            : null,
        pay_method: dto.kind === 'transaction' ? (dto.payMethod ?? '') : null,
        memo: dto.kind === 'transaction' ? dto.memo : null,
        target_type:
          dto.kind === 'transaction' && hasTarget ? dto.targetType : null,
        target_id:
          dto.kind === 'transaction' && hasTarget ? dto.targetId : null,
      },
    });
    return this.toDto(created);
  }

  // 본인 소유 + 미삭제 확인
  private async findOwned(
    userId: number,
    id: number,
  ): Promise<RecurringSchedule> {
    const row = await this.prisma.recurringSchedule.findFirst({
      where: { id, user_id: userId, deleted_at: null },
    });
    if (!row) throw new NotFoundException('자동이체 설정을 찾을 수 없습니다.');
    return row;
  }

  // 자동이체 설정 수정 — 규칙 · 시작일이 바뀌면 처리 기준선을 어제로 당겨, 새 규칙은 오늘 회차부터 만든다(과거 회차를 새 규칙으로 다시 만들지 않는다)
  async update(userId: number, id: number, dto: UpdateRecurringScheduleDto) {
    const existing = await this.findOwned(userId, id);
    const kind = dto.kind ?? existing.kind;
    if (dto.rule) this.validate({ rule: dto.rule });
    // 대상을 보냈으면(null 쌍이면 연동 해제) 그대로, 자산이동이 아닌 유형이면 연동을 푼다 — 남기면 다음 회차가 예적금에 계속 더해진다
    const hasTarget =
      dto.targetType !== undefined && dto.targetId !== undefined;
    const unlink = (dto.txType ?? existing.tx_type) !== 'transfer';
    const ruleChanged =
      (dto.rule !== undefined &&
        JSON.stringify(dto.rule) !== JSON.stringify(existing.rule)) ||
      (dto.startDate !== undefined &&
        dto.startDate !== toDateStr(existing.start_date));
    let lastPeriod: string | undefined;
    if (ruleChanged) {
      const yesterday = addDays(kstToday(), -1);
      // 오늘 회차를 이미 만들었으면(새 형식 기준선이 오늘) 그대로 둔다. 옛 형식(월 · 연)은 그 기간 끝날로 어림한 값이라
      // 새 규칙의 기준선으로 쓰면 오늘부터 그 끝날까지 회차가 빠진다
      const mark = isDayMark(existing.last_period)
        ? markOf(existing.last_period)
        : null;
      lastPeriod = toDateStr(mark && mark > yesterday ? mark : yesterday);
    }

    const updated = await this.prisma.recurringSchedule.update({
      where: { id },
      data: {
        last_period: lastPeriod,
        rule:
          dto.rule !== undefined
            ? (dto.rule as Prisma.InputJsonValue)
            : undefined,
        start_date: dto.startDate ? new Date(dto.startDate) : undefined,
        active: dto.active,
        tx_type: kind === 'transaction' ? dto.txType : undefined,
        title: kind === 'transaction' ? dto.title : undefined,
        category: kind === 'transaction' ? dto.category : undefined,
        amount:
          kind === 'transaction' && dto.amount !== undefined
            ? new Prisma.Decimal(dto.amount)
            : undefined,
        pay_method: kind === 'transaction' ? dto.payMethod : undefined,
        memo:
          kind === 'transaction' && dto.memo !== undefined
            ? dto.memo || null // '' 는 지우기
            : undefined,
        target_type: unlink ? null : hasTarget ? dto.targetType : undefined,
        target_id: unlink ? null : hasTarget ? dto.targetId : undefined,
      },
    });
    return this.toDto(updated);
  }

  // 활성/일시정지 토글
  async toggle(userId: number, id: number) {
    const existing = await this.findOwned(userId, id);
    const updated = await this.prisma.recurringSchedule.update({
      where: { id },
      data: { active: !existing.active },
    });
    return this.toDto(updated);
  }

  // 삭제 (soft delete) — 이미 생성된 회차(거래)는 그대로 유지, 향후 생성만 중단
  async remove(userId: number, id: number) {
    await this.findOwned(userId, id);
    await this.prisma.recurringSchedule.update({
      where: { id },
      data: { deleted_at: new Date() },
    });
    return { id };
  }
}
