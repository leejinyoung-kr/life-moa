import { describe, expect, it } from 'vitest';
import { visibleSelection } from '../../lib/useRowSelection';

// 다중 선택 — 일괄 삭제는 지금 보이는 행 중 고른 것만 대상으로 한다
describe('visibleSelection', () => {
  // 예전에는 검색 조건을 바꿔도 이전 결과에서 고른 id 가 남아, 보이지 않는 항목까지 같이 지웠다
  it('지금 목록에 없는 선택은 뺀다', () => {
    const picked = new Set([1, 2, 9]);
    expect([...visibleSelection(picked, [2, 3, 4])]).toEqual([2]);
  });

  it('보이는 행을 다 골랐으면 그대로', () => {
    expect([...visibleSelection(new Set([3, 4]), [3, 4])]).toEqual([3, 4]);
  });
});
