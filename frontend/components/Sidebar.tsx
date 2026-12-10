'use client';

/**
 * 데스크톱 좌측 메뉴 (232px). 글자 로고 · 묶음별 메뉴 · 아래 사용자 줄(누르면 로그아웃).
 * 묶음(1차 메뉴)은 접혀 있고 누르면 항목(2차 메뉴)이 펼쳐진다. 지금 화면이 속한 묶음만 처음에 펼쳐 둔다.
 * 1024 미만(휴대폰 · 태블릿)에서는 숨기고 아래 메뉴 + 같은 내용의 왼쪽 서랍(MoreSheet)이 대신한다.
 */
import { useState } from 'react';
import Link from 'next/link';
import { useApiQuery } from '@/lib/query';
import { qk } from '@/lib/queryKeys';
import type { Settings } from '@/lib/settings';
import { NAV, type NavSection } from '@/lib/nav';
import { useUnreadCount } from '@/lib/useUnreadCount';
import { IconCaret, IconLogout } from './icons';
import Wordmark from './Wordmark';

// 메뉴 줄 오른쪽 개수 배지 (안 읽은 알림)
function CountBadge({ count }: { count: number }) {
  return (
    <span className="min-w-[18px] h-[18px] px-[5px] rounded-full bg-danger text-on-solid text-[0.68rem] leading-[18px] text-center">
      {count > 99 ? '99+' : count}
    </span>
  );
}

// 메뉴 한 줄 — 고른 메뉴는 둥근 옅은 초록 바탕 + 진한 초록 굵은 글자. sub 는 사이드바 2차 메뉴(들여 씀)
export function NavLink({
  href,
  icon,
  label,
  active,
  count,
  size = 'md',
  sub,
  onClick,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  active: boolean;
  count?: number;
  size?: 'md' | 'lg';
  sub?: boolean;
  onClick?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`flex items-center gap-2.5 rounded-ui transition-colors [&_svg]:shrink-0 ${sub ? 'pl-8 pr-2.5' : 'px-2.5'} ${size === 'lg' ? 'min-h-11 text-[0.94rem] [&_svg]:w-[19px] [&_svg]:h-[19px]' : 'min-h-9 text-[0.875rem] [&_svg]:w-[17px] [&_svg]:h-[17px]'} ${active ? 'bg-accent-dim text-accent-dark font-semibold' : 'text-secondary hover:bg-hover hover:text-primary'}`}
    >
      {icon}
      <span className="flex-1">{label}</span>
      {count ? <CountBadge count={count} /> : null}
    </Link>
  );
}

// 로그인 사용자 + 로그아웃 — 이니셜 · 이름 · 이메일 · 로그아웃 아이콘을 한 직사각형 버튼으로 묶어 어디를 눌러도 로그아웃
export function UserLine({ onLogout, size = 'md' }: { onLogout?: () => void; size?: 'md' | 'lg' }) {
  // 설정의 표시 이름을 쓴다 — 설정 화면과 같은 캐시라 거기서 저장하면 바로 바뀐다 (없으면 계정 이름)
  const s = useApiQuery<Settings>(qk.settings.detail(), '/settings').data ?? null;
  const name = s?.displayName || s?.user.name || '사용자';
  return (
    <button
      type="button"
      onClick={onLogout}
      title="로그아웃"
      aria-label={`로그아웃 (${name})`}
      className={`group w-full flex items-center gap-2.5 px-2.5 rounded-ui text-left transition-colors cursor-pointer hover:bg-hover ${size === 'lg' ? 'min-h-14' : 'min-h-12'}`}
    >
      <span className="w-8 h-8 rounded-full bg-accent-dim text-accent-dark font-semibold grid place-items-center text-[0.8rem] shrink-0">
        {name.charAt(0)}
      </span>
      <span className="flex-1 min-w-0 flex flex-col leading-tight">
        <span className="text-[0.84rem] font-medium text-primary truncate">{name}</span>
        <span className="text-[0.75rem] text-muted truncate">{s?.user.email ?? ''}</span>
      </span>
      <span className="flex items-center gap-1 shrink-0 text-muted text-[0.75rem] transition-colors group-hover:text-primary [&_svg]:w-[18px] [&_svg]:h-[18px]">
        {size === 'lg' && '로그아웃'}
        <IconLogout />
      </span>
    </button>
  );
}

// 1차 메뉴(묶음) 한 개 — 이름 줄을 누르면 2차 메뉴를 펼치거나 접는다. 접혀 있어도 안 읽은 알림 수는 이름 줄에 보인다
function NavGroup({
  section,
  open,
  activePath,
  unread,
  size = 'md',
  onToggle,
  onPick,
}: {
  section: NavSection;
  open: boolean;
  activePath: string;
  unread: number;
  size?: 'md' | 'lg';
  onToggle: () => void;
  onPick: () => void;
}) {
  const id = `nav-group-${section.label}`;
  const hasActive = section.items.some((it) => it.href === activePath);
  const groupCount = section.items.some((it) => it.badge === 'unread') ? unread : 0;
  return (
    <div className="flex flex-col">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={id}
        className={`flex items-center gap-2.5 px-2.5 rounded-ui text-left transition-colors hover:bg-hover hover:text-primary [&_svg]:shrink-0 ${size === 'lg' ? 'min-h-11 text-[0.94rem] [&_svg]:w-[19px] [&_svg]:h-[19px]' : 'min-h-9 text-[0.875rem] [&_svg]:w-[17px] [&_svg]:h-[17px]'} ${hasActive ? 'text-primary font-semibold' : 'text-secondary'}`}
      >
        {section.icon}
        <span className="flex-1">{section.label}</span>
        {!open && groupCount > 0 && <CountBadge count={groupCount} />}
        <IconCaret className={`text-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {/* grid-rows 0fr ↔ 1fr 로 높이를 몰라도 부드럽게 접고 편다. 접힌 동안은 inert 로 탭 이동에서 뺀다 */}
      <div
        id={id}
        inert={!open}
        className={`grid transition-[grid-template-rows] duration-200 ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
      >
        <div className="overflow-hidden flex flex-col gap-px">
          {section.items.map((it) => (
            <NavLink
              key={it.href}
              sub
              size={size}
              href={it.href}
              icon={it.icon}
              label={it.label}
              active={activePath === it.href}
              count={it.badge === 'unread' ? unread : undefined}
              onClick={onPick}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

// 사이드바 · 휴대폰 메뉴 서랍이 같이 쓰는 안쪽 — 글자 로고(+ headerAction) · 묶음별 메뉴 · 사용자 줄. onPick 은 메뉴를 고른 뒤 (서랍 닫기)
export function SideMenu({
  activePath = '/dashboard',
  onLogout,
  onPick,
  headerAction,
  size = 'md',
}: {
  activePath?: string;
  onLogout?: () => void;
  onPick?: () => void;
  headerAction?: React.ReactNode;
  size?: 'md' | 'lg';
}) {
  const unread = useUnreadCount();
  // 펼친 1차 메뉴 — 처음에는 지금 화면이 속한 묶음만
  const [openGroups, setOpenGroups] = useState<Set<string>>(
    () => new Set(NAV.filter((s) => s.label && s.items.some((it) => it.href === activePath)).map((s) => s.label)),
  );

  // 1차 메뉴 펼침/접힘 — 다른 묶음은 그대로 둔다
  const toggle = (label: string) =>
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });

  return (
    <>
      <div className="h-[var(--header-h)] flex items-center gap-2 pl-5 pr-2 border-b border-border shrink-0">
        <Link href="/dashboard" onClick={onPick} className="flex-1 flex items-center">
          <Wordmark />
        </Link>
        {headerAction}
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-3.5 flex flex-col gap-1" aria-label="주 메뉴">
        {NAV.map((section) =>
          section.label ? (
            <NavGroup
              key={section.label}
              section={section}
              open={openGroups.has(section.label)}
              activePath={activePath}
              unread={unread}
              size={size}
              onToggle={() => toggle(section.label)}
              // 2차 메뉴를 고르면 그 묶음만 펼쳐 두고 나머지는 접는다
              onPick={() => {
                setOpenGroups(new Set([section.label]));
                onPick?.();
              }}
            />
          ) : (
            section.items.map((it) => (
              <NavLink
                key={it.href}
                size={size}
                href={it.href}
                icon={it.icon}
                label={it.label}
                active={activePath === it.href}
                count={it.badge === 'unread' ? unread : undefined}
                onClick={onPick}
              />
            ))
          ),
        )}
      </nav>

      <div className="px-2.5 py-2.5 border-t border-border">
        <UserLine size={size} onLogout={onLogout} />
      </div>
    </>
  );
}

export default function Sidebar({
  activePath = '/dashboard',
  onLogout,
}: {
  activePath?: string;
  onLogout?: () => void;
}) {
  return (
    <aside className="w-[var(--sidebar-w)] h-screen bg-background border-r border-border flex flex-col fixed top-0 left-0 z-[100] max-lg:hidden">
      <SideMenu activePath={activePath} onLogout={onLogout} />
    </aside>
  );
}
