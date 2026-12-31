/**
 * 공통 폼 입력 그룹 + 모달 푸터 (Tailwind).
 * 여러 모달(가계부/구독/자산 등)에서 중복되던 Field/SaveFooter 를 통합한다.
 * .input 은 공통 폼 프리미티브라 globals 클래스를 그대로 쓴다.
 */
import type { ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';
import Button from './Button';

// 칸 아래 오류 문구 — 이름표 없는 칸(표 줄 · 한 줄 추가 폼)도 같은 모양으로. 그때 칸에는 aria-invalid 를 단다
export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <span className="text-[0.75rem] text-danger flex items-center gap-1.5 leading-[1.4] mt-1">
      <AlertCircle size={13} className="shrink-0" aria-hidden />
      {message}
    </span>
  );
}

// 라벨 + 입력요소 (label 로 감싸 접근성 이름 연결). error 가 있으면 안의 .input 이 빨간 테두리가 된다
export function Field({
  label,
  required,
  error,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5" data-invalid={error ? '' : undefined}>
      <span className="text-[0.78rem] text-muted flex items-center gap-1">
        {label}
        {required && <span className="text-danger">*</span>}
      </span>
      {children}
      <FieldError message={error} />
    </label>
  );
}

// 라벨 + 묶음 선택(Segmented) 칸 — Field(label)에 넣으면 라벨을 눌러도 첫 칸이 눌려서 span 라벨로 따로 둔다
export function FieldGroup({ label, required, children }: { label: string; required?: boolean; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[0.78rem] text-muted flex items-center gap-1">
        {label}
        {required && <span className="text-danger">*</span>}
      </span>
      {children}
    </div>
  );
}

// 긴 창의 입력 묶음 — 한 묶음 = 한 질문(무엇을 · 언제 …). no 를 주면 번호를 붙이고, 첫 묶음이 아니면 위에 선을 긋는다
export function FormGroup({
  no,
  title,
  first,
  children,
}: {
  no?: number;
  title: string;
  first?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={`flex flex-col gap-3 ${first ? '' : 'pt-4 border-t border-border-subtle'}`}>
      <div className="flex items-baseline gap-2 text-[0.8125rem] font-semibold text-accent-dark">
        {no !== undefined && <span className="font-bold text-[1.0625rem]">{no}</span>}
        {title}
      </div>
      {children}
    </section>
  );
}

// 모달 공통 푸터 (취소/저장) — 저장 중 비활성화
export function ModalFooter({
  onClose,
  onSave,
  saving,
  saveLabel = '저장',
  saveDisabled,
}: {
  onClose: () => void;
  onSave: () => void;
  saving: boolean;
  saveLabel?: string;
  saveDisabled?: boolean;
}) {
  return (
    <>
      <Button variant="ghost" onClick={onClose} disabled={saving}>
        취소
      </Button>
      <Button onClick={onSave} disabled={saveDisabled} loading={saving} loadingLabel="저장 중...">
        {saveLabel}
      </Button>
    </>
  );
}
