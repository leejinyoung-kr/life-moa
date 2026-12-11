'use client';

/**
 * 공통 앱 레이아웃 셸 (Tailwind).
 * 데스크톱(≥1024): 사이드바 + 상단바 + 본문(남은 너비를 꽉 채운다). 휴대폰 · 태블릿: 상단바 + 본문 + 아래 메뉴 + '전체 메뉴' 시트.
 * 셸만 lg 에서 나눈다 — 768 에 사이드바(232)를 두면 본문이 460px 남짓이라 표가 화면 밖으로 밀린다. 화면 안 요소는 그대로 md 기준.
 * 모든 인증 페이지(대시보드 등)가 이 셸로 콘텐츠를 감싼다.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import BottomNav from './BottomNav';
import MoreSheet from './MoreSheet';
import VaultUnlockModal from './VaultUnlockModal';
import DemoBand from './DemoBand';
import { logout } from '@/api/auth';
import { resetPushSync, syncPushSubscription } from '@/lib/push';
import { leaveToLogin } from '@/lib/signout';
import { notify } from '@/lib/toast';

interface AppShellProps {
  /** 현재 경로 (메뉴 선택 표시) */
  activePath?: string;
  /** 로그아웃 핸들러 (미지정 시 기본 동작: 토큰 제거 후 /login 이동) */
  onLogout?: () => void;
  /** 본문 여백 래퍼 없이 children 직접 렌더 (전체 높이 레이아웃용) */
  bare?: boolean;
  /** 페이지 콘텐츠 */
  children: ReactNode;
}

export default function AppShell({ activePath, onLogout, bare, children }: AppShellProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const closeMore = useCallback(() => setMoreOpen(false), []);

  // 로그인한 화면에 들어오면 이 기기의 푸시 구독을 지금 세션에 다시 묶는다
  useEffect(() => {
    void syncPushSubscription();
  }, []);

  // 기본 로그아웃 — 서버 refresh 쿠키 + 로컬 토큰 제거 후 로그인 페이지를 새로 연다(이전 계정 캐시를 버린다). onLogout 지정 시 그것을 우선.
  // 서버가 쿠키를 못 지웠으면 머문다 — 로그인 화면으로 가도 남은 쿠키로 다시 들어오게 된다
  const handleLogout =
    onLogout ??
    (async () => {
      try {
        await logout();
      } catch (e) {
        notify.error(`${(e as Error).message} 다시 시도하세요.`);
        return;
      }
      resetPushSync();
      leaveToLogin();
    });

  return (
    <>
      <div className="flex min-h-screen">
        <Sidebar activePath={activePath} onLogout={handleLogout} />
        <div className="ml-[var(--sidebar-w)] flex-1 min-w-0 min-h-screen flex flex-col max-lg:ml-0 max-lg:pb-[calc(60px+env(safe-area-inset-bottom))]">
          <DemoBand />
          <TopBar />
          {bare ? children : <main className="w-full p-8 max-md:p-4 overflow-x-hidden">{children}</main>}
        </div>
      </div>
      <BottomNav activePath={activePath} moreOpen={moreOpen} onMore={() => setMoreOpen((v) => !v)} />
      <MoreSheet open={moreOpen} activePath={activePath} onClose={closeMore} onLogout={handleLogout} />
      {/* 마스터 잠금 해제 모달 — reveal 류 요청 423 시 자동 표시 */}
      <VaultUnlockModal />
    </>
  );
}
