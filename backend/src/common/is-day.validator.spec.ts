import { validateSync } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { CreateTransactionDto } from '../transaction/dto/create-transaction.dto';

describe('IsDay — 날짜 전용 칸', () => {
  const errorsFor = (date: string) =>
    validateSync(
      plainToInstance(CreateTransactionDto, {
        type: 'expense',
        date,
        title: 't',
        category: 'c',
        amount: 1,
      }),
    ).filter((e) => e.property === 'date');

  it('달력에 있는 YYYY-MM-DD 는 통과', () => {
    expect(errorsFor('2026-12-04')).toHaveLength(0);
    expect(errorsFor('2028-02-29')).toHaveLength(0);
  });

  // 예전 @IsDateString 은 아래 값을 받아 다른 날짜로 저장했다
  it.each(['2026-02-30', '2026-12-04T00:00:00+09:00', '2026-12-4', '20261204'])(
    '%p 는 거부',
    (v) => {
      expect(errorsFor(v)).toHaveLength(1);
    },
  );
});
