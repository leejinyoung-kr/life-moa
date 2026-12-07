import { Injectable } from '@nestjs/common';
import { Prisma, Subscription } from '@prisma/client';
import { Job } from '@leejinyoung-kr/core-jobs';
import { PrismaService } from '../prisma/prisma.service';
import { ExchangeRateService } from '../exchange-rate/exchange-rate.service';
import { pastBillingDates } from '../subscription/billing-date.util';
import { addDays, kstDate, kstToday } from '@leejinyoung-kr/core-time';

// 구독 자동 등록 내역의 가계부 카테고리 — 가계부 소분류 「구독·정기결제」
const LEDGER_CATEGORY = 'insurance_subscription';

type DueRow = Pick<
  Subscription,
  | 'id'
  | 'user_id'
  | 'name'
  | 'amount'
  | 'currency'
  | 'pay_method'
  | 'auto_ledger'
  | 'memo'
  | 'cycle'
  | 'status'
  | 'next_payment_date'
  | 'billing_day'
  | 'created_at'
>;

@Injectable()
export class SubscriptionCronService {
  constructor(
    private prisma: PrismaService,
    private exchangeRate: ExchangeRateService,
  ) {}

  // 매일 오전 8시 — 가계부 자동 등록이 켜져 있으면 오늘까지의 결제일마다 그 날짜로 지출 내역을 만든다(결제일 당일 아침에 보이게, 2026-12-07 — 전에는 다음 날 0시 5분).
  // 결제일 넘기기는 전처럼 지난 결제일만 — 오늘 결제는 대시보드 D-day · 캘린더 · 체험 종료 배너에 그날 하루 남아 있어야 한다. 월/연은 원래 결제일 billing_day 기준.
  // 체험은 종료일이 지나면 유료 전환으로 보고 활성으로 바꾼다. 일시정지는 결제가 없으니 그대로 둔다. 오전 9시 결제 알림(D-7/3/1)보다 먼저 돈다
  @Job({
    name: 'subscription-roll-forward',
    cron: '0 8 * * *',
    leaseMs: 5 * 60_000,
  })
  async rollForwardPastDue(): Promise<string> {
    const today = kstToday();
    // pastBillingDates 는 기준일 전 결제일만 돌려준다 — 가계부는 오늘 결제일까지 넣으려고 기준을 내일로
    const tomorrow = addDays(today, 1);
    const rows = await this.prisma.subscription.findMany({
      where: {
        deleted_at: null,
        status: { not: 'paused' },
        next_payment_date: { lt: tomorrow },
      },
      select: {
        id: true,
        user_id: true,
        name: true,
        amount: true,
        currency: true,
        pay_method: true,
        auto_ledger: true,
        memo: true,
        cycle: true,
        status: true,
        next_payment_date: true,
        billing_day: true,
        created_at: true,
      },
    });

    // 환율은 새로 만들 USD 내역이 있을 때 처음 한 번만 조회. 실패하면 그 구독은 내역도 결제일도 그대로 두고 다음 날 다시 한다(내역을 빠뜨리지 않게)
    let usdRate: number | null | undefined;
    const rateOnce = async () => {
      if (usdRate === undefined)
        usdRate = await this.exchangeRate
          .getExchangeRate('USD', 'KRW')
          .catch(() => null);
      return usdRate;
    };

    let rolled = 0;
    let added = 0;
    let deferred = 0;
    for (const r of rows) {
      const { next } = pastBillingDates(
        r.next_payment_date,
        r.cycle,
        r.billing_day,
        today,
      );
      const { past } = pastBillingDates(
        r.next_payment_date,
        r.cycle,
        r.billing_day,
        tomorrow,
      );
      // 구독을 등록하기 전 결제일은 이미 손으로 넣었을 수 있어 만들지 않는다
      const since = kstDate(r.created_at);
      const dates = r.auto_ledger
        ? past.filter((d) => d.toISOString().slice(0, 10) >= since)
        : [];
      // 지운 내역까지 포함해 이미 만든 결제일은 건너뛴다 — 결제 실패로 지운 내역이 다시 생기지 않게. 오늘 넣은 내역은 다음 날 결제일을 넘길 때 다시 만들지 않는다
      const made = dates.length
        ? await this.prisma.transaction.findMany({
            where: { subscription_id: r.id, date: { in: dates } },
            select: { date: true },
          })
        : [];
      const have = new Set(made.map((m) => m.date.getTime()));
      const todo = dates.filter((d) => !have.has(d.getTime()));
      const rolls = next.getTime() !== r.next_payment_date.getTime();
      if (!rolls && !todo.length) continue;

      const rate =
        r.currency === 'USD' && todo.length ? await rateOnce() : null;
      if (r.currency === 'USD' && todo.length && rate === null) {
        deferred += 1;
        continue;
      }

      // 읽은 값 그대로일 때만 — 환율 조회 등을 하는 사이 일시정지 · 해지 · 결제일 수정을 했으면 이번엔 건너뛴다
      const unchanged: Prisma.SubscriptionWhereInput = {
        id: r.id,
        deleted_at: null,
        status: r.status,
        next_payment_date: r.next_payment_date,
        cycle: r.cycle,
        billing_day: r.billing_day,
        auto_ledger: r.auto_ledger,
        amount: r.amount,
        currency: r.currency,
      };
      const done = await this.prisma.$transaction(async (tx) => {
        if (rolls) {
          const { count } = await tx.subscription.updateMany({
            where: unchanged,
            data: {
              next_payment_date: next,
              ...(r.status === 'trial' ? { status: 'active' as const } : {}),
            },
          });
          if (!count) return false;
        } else if (
          !(await tx.subscription.findFirst({
            where: unchanged,
            select: { id: true },
          }))
        ) {
          return false;
        }
        if (todo.length) {
          await tx.transaction.createMany({
            data: todo.map((d) => this.ledgerRow(r, d, rate)),
          });
          added += todo.length;
        }
        return true;
      });
      if (done && rolls) rolled += 1;
    }

    const summary = `구독 결제일 ${rolled}건 갱신 · 가계부 ${added}건 추가`;
    if (deferred)
      throw new Error(
        `${summary} — 환율 조회 실패로 USD 구독 ${deferred}건은 내일 다시`,
      );
    return summary;
  }

  // 결제일 하루치 가계부 지출 행 — USD 는 그때 환율로 원화로 바꾸고, 메모는 구독 메모를 그대로 옮긴다
  // 환율은 메모에 적지 않는다 — 실제 카드 결제 금액과 달라 사용자가 금액을 고치면 메모만 틀린 값으로 남는다
  private ledgerRow(
    r: DueRow,
    date: Date,
    usdRate: number | null,
  ): Prisma.TransactionCreateManyInput {
    const isUsd = r.currency === 'USD';
    const amount = isUsd
      ? new Prisma.Decimal(Math.round(r.amount.toNumber() * usdRate!))
      : r.amount;
    return {
      user_id: r.user_id,
      type: 'expense',
      date,
      title: r.name,
      category: LEDGER_CATEGORY,
      amount,
      pay_method: r.pay_method,
      memo: r.memo?.trim() || null,
      subscription_id: r.id,
    };
  }
}
