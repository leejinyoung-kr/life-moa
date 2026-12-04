import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateTransactionDto } from './update-transaction.dto';
import { UpdateRecurringScheduleDto } from '../../recurring-schedule/dto/update-recurring-schedule.dto';

// 자산이동 대상 — 수정에서 둘 다 null 이면 연동 해제, 하나만 주거나 한쪽만 null 이면 거절
describe.each([
  ['거래 수정', UpdateTransactionDto],
  ['자동이체 수정', UpdateRecurringScheduleDto],
])('%s 대상 검증', (_name, Dto) => {
  const errorsOf = async (body: object) =>
    (await validate(plainToInstance(Dto as new () => object, body))).map(
      (e) => e.property,
    );

  // 화면이 연결을 풀 때 보내는 값 — 빼면 서버가 그대로 둔다
  it('둘 다 null 이면 통과한다(연동 해제)', async () => {
    expect(await errorsOf({ targetType: null, targetId: null })).toEqual([]);
  });

  it('예적금 대상은 그대로 통과한다', async () => {
    expect(await errorsOf({ targetType: 'saving', targetId: 3 })).toEqual([]);
  });

  // 예전에는 한쪽만 null 이어도 통과해 target_type: null · target_id: 3 같은 어긋난 값이 저장될 수 있었다
  it('한쪽만 null 이면 거절한다', async () => {
    expect(await errorsOf({ targetType: null, targetId: 3 })).not.toEqual([]);
    expect(
      await errorsOf({ targetType: 'saving', targetId: null }),
    ).not.toEqual([]);
  });
});
