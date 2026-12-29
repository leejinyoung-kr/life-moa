import { describe, expect, it } from 'vitest';
import { isOutsideApp } from '@/components/ui/Button';

// 로그인 버튼처럼 백엔드로 가는 주소는 Next Link(미리 불러오기) 대신 일반 a 로 그려야 한다
describe('isOutsideApp', () => {
  it('백엔드 · 외부 주소는 앱 밖으로 본다', () => {
    expect(isOutsideApp('http://localhost:8000/api/v1/auth/google')).toBe(true);
    expect(isOutsideApp('https://example.com/a')).toBe(true);
    expect(isOutsideApp('//example.com')).toBe(true);
    expect(isOutsideApp('mailto:a@b.c')).toBe(true);
  });

  it('앱 화면 경로는 Link 로 둔다', () => {
    expect(isOutsideApp('/calendar')).toBe(false);
    expect(isOutsideApp('/files?folder=1')).toBe(false);
    expect(isOutsideApp('/dashboard')).toBe(false);
  });
});
