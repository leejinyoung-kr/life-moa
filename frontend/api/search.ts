// search — 서버와 주고받는 모양 · 호출 함수

import { api } from '@/lib/api';
import { paths, withQuery } from './paths';

export type SearchType = 'tx' | 'cred';

export interface SearchEntry {
  type: SearchType;
  title: string;
  sub: string;
  href: string;
}

// 통합 검색 — 가계부 · 계정에서 찾는다
export function searchAll(q: string) {
  return api.get<SearchEntry[]>(withQuery(paths.search, { q }));
}
