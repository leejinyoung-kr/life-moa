'use client';

import { useCallback, useState } from 'react';
import { focusFirstInvalid } from './dialog';

// 폼 필드별 에러 메시지 상태 + 클리어 헬퍼 — 페이지마다 복붙되던 clearErr()를 대체.
export function useFormErrors(initial: Record<string, string> = {}) {
  const [errors, setErrorsState] = useState<Record<string, string>>(initial);

  // 저장할 때 검사 결과를 한꺼번에 — 틀린 칸이 있으면 그려진 다음 첫 오류 칸으로 데려간다
  const setErrors = useCallback((next: Record<string, string>) => {
    setErrorsState(next);
    if (Object.keys(next).length) requestAnimationFrame(focusFirstInvalid);
  }, []);

  // useEffect deps에 안전하게 넣을 수 있도록 참조를 고정한다 (매 렌더 재생성 방지)
  const setError = useCallback((field: string, message: string) => {
    setErrorsState((p) => ({ ...p, [field]: message }));
  }, []);

  const clearError = useCallback((field: string) => {
    setErrorsState((p) => {
      if (!(field in p)) return p;
      const n = { ...p };
      delete n[field];
      return n;
    });
  }, []);

  const reset = useCallback((next: Record<string, string> = {}) => {
    setErrorsState(next);
  }, []);

  return { errors, setErrors, setError, clearError, reset };
}
