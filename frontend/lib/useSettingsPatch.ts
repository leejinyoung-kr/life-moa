'use client';

/**
 * 설정 부분 저장 훅 — 변경 필드만 PUT /settings, 응답으로 캐시를 바로 갱신한다.
 * 설정 · 보안 화면이 같이 쓴다.
 */
import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { notify } from '@/lib/toast';
import { qk } from '@/lib/queryKeys';
import type { Settings } from '@/lib/settings';

// 저장 요청 번호 · 진행 중 개수 — 스위치를 연달아 바꿔 요청이 겹치면 늦게 온 옛 응답이 새 값을 덮지 않게 한다
let lastSeq = 0;
let inFlight = 0;
let overlapped = false;

// 반환 함수: successMsg 가 null 이면 알림 없음, 생략하면 기본 문구
export function useSettingsPatch() {
  const qc = useQueryClient();
  return useCallback(
    async (partial: Record<string, unknown>, successMsg?: string | null) => {
      const seq = ++lastSeq;
      if (inFlight > 0) overlapped = true;
      inFlight += 1;
      try {
        const data = await api.put<Settings>('/settings', partial);
        // 마지막 요청의 응답만 캐시에 바로 넣는다. 겹쳤으면 서버 순서를 알 수 없어 다 끝난 뒤 다시 읽는다
        if (seq === lastSeq) qc.setQueryData(qk.settings.detail(), data);
        if (successMsg !== null) notify.success(successMsg ?? '저장됐습니다.');
        return data;
      } catch (e) {
        notify.error('저장에 실패했습니다.');
        throw e;
      } finally {
        inFlight -= 1;
        if (inFlight === 0 && overlapped) {
          overlapped = false;
          void qc.invalidateQueries({ queryKey: qk.settings.detail() });
        }
      }
    },
    [qc],
  );
}
