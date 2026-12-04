import { ValidateBy, ValidationOptions } from 'class-validator';

// 두 필드가 같이 오거나 같이 비어야 한다 — 하나만 null(또는 생략)이면 거절. 수정에서 둘 다 null 은 「연결 해제」로 쓴다
export function PairedWith(
  other: string,
  options?: ValidationOptions,
): PropertyDecorator {
  return ValidateBy(
    {
      name: 'pairedWith',
      constraints: [other],
      validator: {
        validate: (value: unknown, args) =>
          (value == null) ===
          ((args?.object as Record<string, unknown>)[other] == null),
        defaultMessage: (args) =>
          `${args?.property} 과 ${other} 는 같이 보내거나 같이 비워야 합니다.`,
      },
    },
    options,
  );
}
