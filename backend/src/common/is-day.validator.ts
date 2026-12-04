import { isDay } from '@leejinyoung-kr/core-time';
import { ValidateBy, type ValidationOptions } from 'class-validator';

// 날짜 전용 칸 검사 — 달력에 있는 'YYYY-MM-DD' 만 받는다.
// @IsDateString 은 '2026-02-30'(3월 2일로 넘어감)과 시각 · 시간대가 붙은 값(UTC 전날로 바뀜)도 통과시킨다
export function IsDay(options?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: 'isDay',
      validator: {
        validate: (value: unknown) => typeof value === 'string' && isDay(value),
        defaultMessage: () => '$property 은(는) YYYY-MM-DD 날짜여야 합니다.',
      },
    },
    options,
  );
}
