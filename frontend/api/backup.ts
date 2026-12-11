// backup — 백업 내려받기 · 가져오기 호출

import { api, apiDownload } from '@/lib/api';
import { paths } from './paths';

// 계정 백업(JSON) 내려받기
export function exportCredentialsBackup() {
  return apiDownload(paths.backup.exportCredentials, '계정백업.json');
}

// 전체 백업(zip) 내려받기
export function exportAllBackup() {
  return apiDownload(paths.backup.exportAll, '생활모아-백업.zip');
}

// 계정 백업 가져오기
export function importCredentialsBackup(file: File) {
  return api.upload<{ imported: number; skipped: number; errors: string[] }>(paths.backup.importCredentials, file);
}
