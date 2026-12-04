import { BadRequestException, PipeTransform } from '@nestjs/common';

// 선택 쿼리 id(?folderId=) 검사 — 없으면 undefined, 있으면 양의 정수만 받는다.
// 'abc' · '0' 을 「없음」으로 바꾸면 폴더 비우기가 보관함 전체 비우기로 바뀌므로 400 으로 막는다
export class OptionalIdPipe implements PipeTransform<
  string | undefined,
  number | undefined
> {
  transform(value: string | undefined): number | undefined {
    if (value === undefined) return undefined;
    if (!/^[1-9]\d{0,9}$/.test(value)) {
      throw new BadRequestException('id 는 양의 정수여야 합니다.');
    }
    const id = Number(value);
    if (id > 2_147_483_647) {
      throw new BadRequestException('id 는 양의 정수여야 합니다.');
    }
    return id;
  }
}
