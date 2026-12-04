'use client';

import { useState } from 'react';

// 고른 것 중 지금 보이는 행만 — 검색 조건 · 페이지가 바뀌어 안 보이게 된 선택은 일괄 삭제 대상에서 뺀다
export function visibleSelection<T>(picked: Set<T>, ids: T[]): Set<T> {
  return new Set(ids.filter((id) => picked.has(id)));
}

// 행 다중선택 상태 — 체크박스 단건 토글/전체선택/해제 공통 로직.
// id 타입은 number(보통) 또는 string(예: 휴지통의 합성 key) 모두 지원.
// ids 는 현재 화면에 보이는 행들의 id 배열 (보통 paged.map((r) => r.id)). selected 는 그중 고른 것만 돌려준다
export function useRowSelection<T = number>(ids: T[]) {
  const [picked, setSelected] = useState<Set<T>>(new Set());
  const selected = visibleSelection(picked, ids);

  function toggle(id: T) {
    setSelected((prev) => {
      const next = visibleSelection(prev, ids);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // 현재 보이는 행이 모두 선택돼 있으면 전체해제, 아니면 전체선택
  function toggleAll() {
    const allSelected = ids.length > 0 && ids.every((id) => selected.has(id));
    setSelected(allSelected ? new Set() : new Set(ids));
  }

  function clear() {
    setSelected(new Set<T>());
  }

  const allChecked = ids.length > 0 && ids.every((id) => selected.has(id));

  return { selected, setSelected, toggle, toggleAll, clear, allChecked };
}
