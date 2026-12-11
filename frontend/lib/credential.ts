// 랜덤 비밀번호 생성 — 영대소문자+숫자 기본, 옵션으로 특수문자 포함 (crypto 난수)
export function generatePassword(length = 16, withSymbols = true): string {
  const base = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const symbols = '!@#$%^&*()-_=+[]{}';
  const pool = withSymbols ? base + symbols : base;
  const arr = new Uint32Array(length);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => pool[n % pool.length]).join('');
}

// ISO → 'YYYY.MM.DD' (브라우저 시간대 날짜 — 앞 10자를 자르면 UTC 날짜라 새벽 0~9시에 고친 것이 전날로 보인다)
export function fmtCredDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

// 비밀번호 강도(0~100) 추정 — 길이·문자종류 기반
export function pwStrength(pw: string): { pct: number; tone: 'danger' | 'warning' | 'green'; label: string } {
  if (!pw) return { pct: 0, tone: 'danger', label: '—' };
  let score = 0;
  if (pw.length >= 8) score += 30;
  if (pw.length >= 12) score += 20;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 20;
  if (/\d/.test(pw)) score += 15;
  if (/[^A-Za-z0-9]/.test(pw)) score += 15;
  const pct = Math.min(score, 100);
  if (pct >= 75) return { pct, tone: 'green', label: '강함' };
  if (pct >= 45) return { pct, tone: 'warning', label: '보통 — 12자 이상 + 특수문자 권장' };
  return { pct, tone: 'danger', label: '약함 — 길이·문자 종류를 늘리세요' };
}
