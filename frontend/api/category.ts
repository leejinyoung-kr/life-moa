// category — 서버와 주고받는 모양 · 호출 함수

import { api } from '@/lib/api';
import { paths, withQuery } from './paths';

export type CategoryDomain = 'transaction' | 'pay_method' | 'subscription' | 'saving' | 'bank' | 'credential_cat';

export interface CodeItem {
  id: number;
  domain: string;
  code: string;
  label: string;
  parentCode: string | null; // 소분류면 대분류 code (가계부 도메인 2계층)
  sortOrder: number;
  isActive: boolean;
}

export interface Category {
  id: number;
  domain: string;
  code: string;
  label: string;
  parentCode: string | null; // 소분류면 대분류 code, 대분류·단일계층이면 null
  sortOrder: number;
  isActive: boolean;
}

// 분류 목록 (화면 선택지용)
export function getCategories(domain: CategoryDomain) {
  return api.get<Category[]>(withQuery(paths.categories.list, { domain }));
}

// 분류 목록 (코드 관리용 — 꺼 둔 것 · 순서 포함)
export function getCodeItems(domain: CategoryDomain) {
  return api.get<CodeItem[]>(withQuery(paths.categories.list, { domain }));
}

// 분류 추가
export function createCategory(body: object) {
  return api.post(paths.categories.list, body);
}

// 분류 고치기 (이름 · 켜기 · 순서)
export function updateCategory(id: number, body: object) {
  return api.patch(paths.categories.one(id), body);
}

// 분류 지우기
export function deleteCategory(id: number) {
  return api.del(paths.categories.one(id));
}

// 기본 분류 채우기
export function seedCategories(domain: CategoryDomain) {
  return api.post(withQuery(paths.categories.seed, { domain }), {});
}
