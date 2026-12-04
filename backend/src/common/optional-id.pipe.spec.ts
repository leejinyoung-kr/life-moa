import { BadRequestException } from '@nestjs/common';
import { OptionalIdPipe } from './optional-id.pipe';

describe('OptionalIdPipe', () => {
  const pipe = new OptionalIdPipe();

  it('값이 없으면 undefined (보관함 전체)', () => {
    expect(pipe.transform(undefined)).toBeUndefined();
  });

  it('양의 정수는 숫자로 바꾼다', () => {
    expect(pipe.transform('42')).toBe(42);
  });

  // 예전에는 'abc' · '0' 이 「폴더 없음」 이 되어 비우기가 보관함 전체를 지웠다
  it.each(['abc', '0', '-1', '1.5', '', ' 3', '99999999999'])(
    '잘못된 값 %p 는 400',
    (v) => {
      expect(() => pipe.transform(v)).toThrow(BadRequestException);
    },
  );
});
