// 여러 기능이 같이 쓰는 응답 모양

// 서버 페이지네이션 응답 형태 — 백엔드 Paginated<T> 와 1:1.
// 추가 집계(no2fa·doneCount·sum 등)는 호출부에서 교집합 타입으로 확장한다.
export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

// 엑셀 · JSON 가져오기 결과
export interface ImportResult {
  imported: number;
  failed: number;
  errors: { row: number; message: string }[];
}
