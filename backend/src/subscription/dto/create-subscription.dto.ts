import {
  SubscriptionCurrency,
  SubscriptionCycle,
  SubscriptionStatus,
} from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { IsDay } from '../../common/is-day.validator';

export class CreateSubscriptionDto {
  @IsString()
  @MaxLength(100)
  name: string;

  // 카테고리 코드 (ott/music/cloud/shopping/ai/etc)
  @IsString()
  @MaxLength(50)
  category: string;

  // 결제금액(원). 주기당 청구 금액(연 구독이면 연 금액)
  @IsNumber()
  amount: number;

  // 통화 (KRW/USD). 미지정 시 서비스 레이어에서 KRW로 처리
  @IsOptional()
  @IsEnum(SubscriptionCurrency)
  currency?: SubscriptionCurrency;

  @IsEnum(SubscriptionCycle)
  cycle: SubscriptionCycle;

  @IsOptional()
  @IsEnum(SubscriptionStatus)
  status?: SubscriptionStatus;

  // 다음 결제일 (YYYY-MM-DD)
  @IsDay()
  nextPaymentDate: string;

  // 코드 관리 pay_method code (ADR 0009)
  @IsString()
  @MaxLength(50)
  payMethod: string;

  // 가계부 자동 등록 — 미지정 시 켜짐
  @IsOptional()
  @IsBoolean()
  autoLedger?: boolean;

  // 마지막 사용일 (YYYY-MM-DD) — 수정에서 null 이면 지운다
  @IsOptional()
  @IsDay()
  lastUsedAt?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  memo?: string;
}
