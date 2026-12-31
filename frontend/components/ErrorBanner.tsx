'use client';

import { AlertCircle } from 'lucide-react';
import Button from './ui/Button';

// 조회 실패 시 표시하는 인라인 배너 — 위쪽 2px 선 + 옅은 지출 색 바탕.
// 조회 실패면 onRetry 를 줘 「다시 시도」 를 붙인다. 내용 자리를 통째로 대신할 때는 QueryError 를 쓴다.
// message 가 비면 아무것도 렌더하지 않으므로 호출부에서 조건 분기 없이 그냥 둘 수 있다.
// 간격은 페이지마다 달라 className 으로 덮어쓴다 (기본 mt-3 mb-3).
export default function ErrorBanner({
  message,
  onRetry,
  className = 'mt-3 mb-3',
}: {
  message?: string | null;
  onRetry?: () => void;
  className?: string;
}) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className={`flex gap-2.5 items-start px-4 py-3 rounded-ui border border-danger/25 bg-danger-dim text-[0.8125rem] text-primary ${className}`}
    >
      <AlertCircle size={16} className="text-danger shrink-0 mt-0.5" aria-hidden />
      <span className="flex-1">{message}</span>
      {onRetry && (
        <Button variant="ghost" size="sm" onClick={onRetry}>
          다시 시도
        </Button>
      )}
    </div>
  );
}
