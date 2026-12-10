'use client';

/**
 * 고르는 칸 — 기본 <select> 는 펼친 목록 높이를 브라우저가 정해(항목 20개 안팎) 줄일 수 없어서, 목록을 직접 그린다.
 * 펼친 목록은 rows 줄 높이까지만 보이고 나머지는 스크롤한다. groups 를 주면 묶음 제목(예: 연도) 아래에 나열한다.
 * 표 · 카드의 넘침 상자에 잘리지 않도록 body 에 고정 위치로 띄운다. Esc · 바깥 누름 · 스크롤 · 고르면 닫힌다.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { IconCaret, IconCheck } from '../icons';

// display — 닫힌 칸에 보일 글(묶음 제목이 빠져 뜻이 모자랄 때, 예: 「11월」 대신 「2026년 11월」)
export type SelectOption = { value: string; label: string; display?: string };
export type SelectGroup = { label: string; options: SelectOption[] };

const ROW = 34; // 항목 한 줄 높이(px) — 펼친 목록 최대 높이 계산에 쓴다
const HEAD = 26; // 묶음 제목 높이(px)

export default function Select({
  value,
  onChange,
  groups,
  label,
  rows = 6,
  size = 'md',
}: {
  value: string;
  onChange: (value: string) => void;
  groups: SelectGroup[];
  label: string;
  rows?: number;
  size?: 'sm' | 'md';
}) {
  const [pos, setPos] = useState<{ top: number; left: number; minWidth: number; up: boolean; height: number } | null>(
    null,
  );
  const [active, setActive] = useState<string | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const flat = groups.flatMap((g) => g.options);
  const current = flat.find((o) => o.value === value);
  // 묶음이 있으면 맨 위 묶음 제목 한 줄을 더해 항목이 rows 줄 보이게 한다
  const maxHeight = rows * ROW + (groups.some((g) => g.label) ? HEAD : 0) + 2;

  // 칸 아래에 연다 — 아래가 모자라고 위가 더 넓으면 위로, 둘 다 모자라면 남은 자리만큼 높이를 줄인다
  function open() {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < maxHeight && above > below;
    setPos({
      top: up ? r.top - 4 : r.bottom + 4,
      left: r.left,
      minWidth: r.width,
      up,
      height: Math.max(ROW * 2, Math.min(maxHeight, up ? above : below)),
    });
    setActive(value);
  }

  // 목록이 창 오른쪽을 넘으면 왼쪽으로 당긴다 (너비는 그려 봐야 안다)
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!pos || !list) return;
    const limit = window.innerWidth - 8 - list.offsetWidth;
    if (pos.left > limit) setPos({ ...pos, left: Math.max(8, limit) });
  }, [pos]);

  // 고르고 닫은 뒤 칸으로 초점을 돌려준다
  function pick(v: string) {
    setPos(null);
    btnRef.current?.focus();
    if (v !== value) onChange(v);
  }

  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!listRef.current?.contains(t) && !btnRef.current?.contains(t)) close();
    };
    // 목록 안을 굴리는 것은 닫지 않는다
    const onScroll = (e: Event) => {
      if (!listRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [pos]);

  // 연 순간과 키보드로 옮길 때 그 항목이 보이게 목록만 굴린다 — scrollIntoView 는 페이지까지 굴려 위 스크롤 감지로 목록이 닫힌다
  useEffect(() => {
    const list = listRef.current;
    if (!pos || active === null || !list) return;
    const el = list.querySelector<HTMLElement>(`[data-value="${CSS.escape(active)}"]`);
    if (!el) return;
    // 묶음 제목이 위에 붙어 있으니 그 높이만큼 가려지지 않게 둔다
    const head = el.parentElement?.querySelector<HTMLElement>('[data-group-head]')?.offsetHeight ?? 0;
    if (el.offsetTop - head < list.scrollTop) list.scrollTop = el.offsetTop - head;
    else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight;
  }, [pos, active]);

  // 칸에서 위아래 · Enter · Esc 로 고른다 (기본 select 와 같은 손놀림)
  function onKeyDown(e: KeyboardEvent) {
    const i = flat.findIndex((o) => o.value === (pos ? active : value));
    const move = (n: number) => {
      const next = flat[Math.min(flat.length - 1, Math.max(0, i + n))];
      if (!next) return;
      if (pos) setActive(next.value);
      else if (next.value !== value) onChange(next.value);
    };
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (e.altKey && !pos) open();
      else move(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      move(-1);
    } else if (e.key === 'Home' && pos) {
      e.preventDefault();
      setActive(flat[0]?.value ?? null);
    } else if (e.key === 'End' && pos) {
      e.preventDefault();
      setActive(flat[flat.length - 1]?.value ?? null);
    }
    // Space 는 버튼 클릭이 keyup 에 나서, 직접 열고 고른다 (keyup 쪽은 아래에서 막는다 — 고르자마자 다시 열리지 않게)
    else if (e.key === ' ') {
      e.preventDefault();
      if (!pos) open();
      else if (active !== null) pick(active);
    } else if (e.key === 'Enter' && pos) {
      e.preventDefault();
      if (active !== null) pick(active);
    }
    // 바깥 Modal 의 Esc 닫기까지 가지 않게 여기서 멈춘다
    else if (e.key === 'Escape' && pos) {
      e.preventDefault();
      e.stopPropagation();
      setPos(null);
    } else if (e.key === 'Tab' && pos) setPos(null);
  }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        role="combobox"
        aria-label={current ? `${label}, ${current.display ?? current.label}` : label}
        aria-haspopup="listbox"
        aria-expanded={!!pos}
        aria-controls={pos ? listId : undefined}
        aria-activedescendant={pos && active !== null ? `${listId}-${active}` : undefined}
        className={`input ${size === 'sm' ? 'input-sm' : ''} w-auto shrink-0 inline-flex items-center gap-1.5 cursor-pointer text-left [&_svg]:w-3.5 [&_svg]:h-3.5 [&_svg]:text-muted`}
        // 카드 · 표 행의 onClick 까지 올라가지 않게 (MoreMenu 와 같다)
        onClick={(e) => {
          e.stopPropagation();
          if (pos) setPos(null);
          else open();
        }}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => {
          if (e.key === ' ') e.preventDefault();
        }}
        // 초점이 칸 밖으로 가면(Ctrl+K 통합 검색 등) 닫는다 — 항목 누르기는 mousedown 을 막아 초점이 칸에 남는다
        onBlur={() => setPos(null)}
      >
        <span className="whitespace-nowrap">{current?.display ?? current?.label ?? ''}</span>
        <IconCaret />
      </button>
      {pos &&
        createPortal(
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={label}
            className="fixed z-[350] overflow-y-auto overscroll-contain bg-background border border-border rounded-ui shadow-raised"
            onClick={(e) => e.stopPropagation()}
            // 항목 · 스크롤 막대를 눌러도 초점이 칸에 남게 (안 그러면 위 onBlur 로 닫힌다)
            onMouseDown={(e) => e.preventDefault()}
            style={{
              left: pos.left,
              minWidth: pos.minWidth,
              maxHeight: pos.height,
              ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }),
            }}
          >
            {groups.map((g) => (
              <div key={g.label} role="group" aria-label={g.label || undefined}>
                {g.label && (
                  <div
                    data-group-head
                    className="sticky top-0 flex items-end px-3 pb-1 text-[0.72rem] font-semibold text-muted bg-background"
                    style={{ height: HEAD }}
                    aria-hidden
                  >
                    {g.label}
                  </div>
                )}
                {g.options.map((o) => {
                  const selected = o.value === value;
                  return (
                    <div
                      key={o.value}
                      id={`${listId}-${o.value}`}
                      data-value={o.value}
                      role="option"
                      aria-selected={selected}
                      className={`flex items-center justify-between gap-3 px-3 cursor-pointer whitespace-nowrap text-[0.84rem] [&_svg]:w-3.5 [&_svg]:h-3.5 ${o.value === active ? 'bg-hover' : ''} ${selected ? 'text-accent font-semibold' : 'text-primary'}`}
                      style={{ height: ROW }}
                      onMouseEnter={() => setActive(o.value)}
                      onClick={() => pick(o.value)}
                    >
                      {o.label}
                      {selected && <IconCheck />}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
