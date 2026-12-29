// file — 서버와 주고받는 모양 · 호출 함수

import { api, apiUploadProgress } from '@/lib/api';
import { paths, withQuery } from './paths';

// 파일 보관함 화면이 함께 쓰는 타입 · 작은 함수

export interface FolderItem {
  id: number;
  name: string;
  parentId: number | null;
  fileCount: number;
  childFolderCount: number;
  createdAt: string;
}

export interface FileItem {
  id: number;
  name: string;
  size: number;
  mimeType: string;
  folderId: number | null;
  createdAt: string;
}

export interface BreadcrumbItem {
  id: number;
  name: string;
}

export interface ListResponse {
  breadcrumb: BreadcrumbItem[];
  folders: FolderItem[];
  files: FileItem[];
  totalBytes: number;
  // 서버 저장 한도(바이트) — 한도를 두지 않은 인스턴스(운영)는 null
  quotaBytes: number | null;
}

// 전체 검색 결과 — 항목마다 위치(루트 → 들어 있는 폴더)가 붙는다
export interface SearchResponse {
  folders: (FolderItem & { path: BreadcrumbItem[] })[];
  files: (FileItem & { path: BreadcrumbItem[] })[];
  truncated: boolean;
}

// ZIP 으로 받기 전 요약
export interface ZipSummary {
  fileCount: number;
  totalBytes: number;
  maxBytes: number;
}

// 비우기 전 요약
export interface ClearSummary {
  folderCount: number;
  fileCount: number;
  totalBytes: number;
}

// 폴더 안 목록 — folderId 가 없으면 맨 위
export function getFiles(folderId?: number | null) {
  return api.get<ListResponse>(withQuery(paths.files.list, { folderId }));
}

// 파일 이름 검색
export function searchFiles(q: string) {
  return api.get<SearchResponse>(withQuery(paths.files.search, { q }));
}

// 파일 올리기 — 진행률을 알려 준다. dir 은 폴더째 올릴 때의 하위 경로
export function uploadFile(
  file: File,
  folderId: number | null | undefined,
  dir: string,
  onProgress: (percent: number) => void,
) {
  return apiUploadProgress(withQuery(paths.files.upload, { folderId, path: dir }), file, onProgress);
}

// 폴더 만들기
export function createFolder(name: string, parentId: number | null) {
  return api.post(paths.files.folders, { name, parentId });
}

// 내려받기 · 미리보기 주소 — inline 이면 브라우저 안에서 연다
export function getFileUrl(id: number, inline = false) {
  return api.get<{ url: string }>(withQuery(paths.files.url(id), { disposition: inline ? 'inline' : undefined }));
}

// 텍스트 파일 내용 (앞부분)
export function getFileText(id: number) {
  return api.get<{ text: string; truncated: boolean }>(paths.files.text(id));
}

// 압축 내려받기 전 크기 · 개수
export function getZipSummary(folderId?: number | null) {
  return api.get<ZipSummary>(withQuery(paths.files.zipSummary, { folderId }));
}

// 압축 내려받기
export function downloadZip(
  folderId: number | null | undefined,
  filename: string,
  onProgress: (received: number) => void,
) {
  return api.download(withQuery(paths.files.zip, { folderId }), filename, onProgress);
}

// 비우기 전 개수
export function getClearSummary(folderId?: number | null) {
  return api.get<ClearSummary>(withQuery(paths.files.clearSummary, { folderId }));
}

// 폴더 비우기 (folderId 가 없으면 전체)
export function clearFiles(folderId?: number | null) {
  return api.del<{ deletedFiles: number; deletedFolders: number }>(withQuery(paths.files.clear, { folderId }));
}

// 파일 지우기
export function deleteFile(id: number) {
  return api.del(paths.files.one(id));
}

// 폴더 지우기
export function deleteFolder(id: number) {
  return api.del(paths.files.folder(id));
}
