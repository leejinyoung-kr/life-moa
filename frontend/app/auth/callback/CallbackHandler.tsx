'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ensureSession } from '@/lib/api';

// 로그인 콜백 — 서버가 심은 refresh 쿠키로 access 를 받아 대시보드로 보낸다 (access 는 URL 에 싣지 않는다)
export default function CallbackHandler() {
  const router = useRouter();

  useEffect(() => {
    void ensureSession().then((ok) => router.replace(ok ? '/dashboard' : '/login'));
  }, [router]);

  return (
    <div className="flex items-center justify-center min-h-screen bg-page text-muted text-[0.875rem]">
      로그인 중...
    </div>
  );
}
