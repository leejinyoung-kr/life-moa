'use client';

import QueryError from './QueryError';

// 페이지 한가운데에 표시하는 공통 "불러오는 중..." 텍스트.
// size: md 는 페이지 전체, sm 은 모달 · 카드 안. 1초 안에 끝나면 글자가 깜빡이지 않게 1초 뒤에 나타난다
export function PageLoading({
  message = '불러오는 중...',
  size = 'md',
  className = '',
}: {
  message?: string;
  size?: 'md' | 'sm';
  className?: string;
}) {
  return (
    <div
      className={`text-center text-muted [animation:fadeIn_0.2s_ease_1s_both] ${size === 'sm' ? 'py-6 text-[0.84rem]' : 'py-16 text-sm'} ${className}`.trim()}
    >
      {message}
    </div>
  );
}

interface QueryLike {
  isLoading: boolean;
  isError: boolean;
  refetch?: () => void;
}

// 단일 쿼리의 로딩/에러/완료 상태를 한 번에 처리.
// dataQuery.isError ? <QueryError .../> : loading ? <PageLoading/> : (...) 패턴을 대체한다.
export default function QueryState({
  query,
  errorMessage,
  loadingMessage,
  children,
}: {
  query: QueryLike;
  errorMessage?: string;
  loadingMessage?: string;
  children: React.ReactNode;
}) {
  if (query.isError) {
    return <QueryError message={errorMessage} onRetry={query.refetch} />;
  }
  if (query.isLoading) {
    return <PageLoading message={loadingMessage} />;
  }
  return <>{children}</>;
}
