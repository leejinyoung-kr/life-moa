'use client';

/**
 * 줄이 없는 목록 — 받는 중이면 로딩 글, 실패면 비움(이유와 「다시 시도」 는 위 ErrorBanner 가 보인다),
 * 거른 결과가 없으면 조건 초기화, 정말 없으면 추가 버튼을 보인다.
 * 표는 TableEmptyRow, 휴대폰 카드는 MobileCardList 의 empty 가 이걸 그린다.
 */
import { iga } from '@/lib/korean';
import EmptyState, { type EmptyAction } from './EmptyState';
import { PageLoading } from './QueryState';

export interface ListEmptyProps {
  query: { isPending: boolean; isError: boolean };
  /** 없는 것의 이름 — 「내역」 이면 「조건에 맞는 내역이 없습니다.」 */
  noun: string;
  /** 거른 것이 없을 때 안내 */
  message: string;
  /** 거른 상태인가 */
  filtered?: boolean;
  onReset?: () => void;
  /** 정말 없을 때 버튼 (추가) */
  add?: EmptyAction;
  size?: 'sm' | 'md' | 'lg';
}

export default function ListEmpty({ query, noun, message, filtered, onReset, add, size }: ListEmptyProps) {
  if (query.isPending) return <PageLoading size="sm" />;
  if (query.isError)
    return <EmptyState size={size} message={`${noun}${iga(noun)} 보이지 않습니다. 위 안내를 확인하세요.`} />;
  if (filtered)
    return (
      <EmptyState
        size={size}
        message={`조건에 맞는 ${noun}${iga(noun)} 없습니다.`}
        action={onReset && { label: '조건 초기화', onClick: onReset }}
      />
    );
  return <EmptyState size={size} message={message} action={add} />;
}
