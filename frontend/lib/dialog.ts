// 열린 창 찾기 · 창 안 초점 — Modal · ConfirmModal · 폼 오류가 같이 쓴다

const DIALOG = '[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]';
const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

// 맨 위에 열린 창 (닫혀 있는 Modal 은 inert 안에 남아 있어 뺀다)
export function topDialog(): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(DIALOG)].filter((d) => !d.closest('[inert]')).at(-1) ?? null;
}

// 창 안에서 초점을 받을 수 있는 요소 (disabled · 숨김 제외)
export function focusables(dialog: HTMLElement | null): HTMLElement[] {
  return [...(dialog?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((el) => el.offsetParent !== null);
}

// Tab 이 창 밖으로 나가지 않게 처음 · 끝에서 돌린다
export function trapTab(e: KeyboardEvent, dialog: HTMLElement | null) {
  const items = focusables(dialog);
  if (items.length === 0) {
    e.preventDefault();
    return;
  }
  const active = document.activeElement;
  const outside = !dialog?.contains(active);
  if (e.shiftKey && (outside || active === items[0])) {
    e.preventDefault();
    items[items.length - 1].focus();
  } else if (!e.shiftKey && (outside || active === items[items.length - 1])) {
    e.preventDefault();
    items[0].focus();
  }
}

// 창을 닫은 뒤 — 연 요소로 초점을 돌리고, 못 돌리면(다시 그려졌거나 목록 행 등) 가려진 창 안에 남지 않게 뺀다
export function restoreFocus(opener: HTMLElement | null, dialog: HTMLElement | null) {
  if (opener?.isConnected) opener.focus();
  const active = document.activeElement as HTMLElement | null;
  if (active && dialog?.contains(active)) active.blur();
}

// 첫 오류 칸으로 스크롤하고 커서를 넣는다 — 열린 창이 있으면 그 안에서만 찾는다
export function focusFirstInvalid() {
  const box = (topDialog() ?? document).querySelector<HTMLElement>('[data-invalid], [aria-invalid="true"]');
  if (!box) return;
  box.scrollIntoView({ block: 'center' });
  const field = box.matches('input, select, textarea')
    ? box
    : box.querySelector<HTMLElement>('input, select, textarea');
  field?.focus({ preventScroll: true });
}
