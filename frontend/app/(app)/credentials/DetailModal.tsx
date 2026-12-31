'use client';

import { useEffect, useRef, useState } from 'react';
import { notify, copyToClipboard } from '@/lib/toast';
import { getBackupCodes, getTotp, revealCredential, saveBackupCodes } from '@/api/credential';
import { getVaultToken } from '@/lib/vault';
import { useLastValue } from '@/lib/useLastValue';
import { isoDate } from '@/lib/date';
import { useFormErrors } from '@/lib/useFormErrors';
import Modal from '@/components/Modal';
import Button from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import IconButton from '@/components/ui/IconButton';
import { IconCopy, IconEye, IconClock, IconClose } from '@/components/icons';
import ServiceTile from './ServiceTile';
import type { Credential, CredentialSecret, TotpCode } from '@/api/credential';

// 설정의 pwAutoHide(10s|30s|1m|none) → ms. none/누락 시 null(자동 숨김 안 함)
function pwAutoHideMs(v: string | undefined): number | null {
  if (v === '10s') return 10000;
  if (v === '30s') return 30000;
  if (v === '1m') return 60000;
  return null;
}

// 상세 한 줄 — 위에 라벨, 아래에 값(왼쪽)과 동작(오른쪽), 줄 사이는 머리카락 선
function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 py-3 border-b border-border-subtle">
      <span className="text-[0.75rem] text-muted">{label}</span>
      <div className="flex items-center gap-2 flex-wrap *:first:flex-1 *:first:min-w-0">{children}</div>
    </div>
  );
}

// 계정 상세 모달 — 열릴 때 reveal 로 원문을 받아 비밀번호 마스킹/표시/복사 (표시 시 설정한 시간 후 자동 숨김)
export default function DetailModal({
  cred,
  pwAutoHide,
  onClose,
  onEdit,
  onDelete,
  onChanged,
}: {
  cred: Credential | null;
  pwAutoHide?: string;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onChanged: () => void;
}) {
  const [secret, setSecret] = useState<CredentialSecret | null>(null);
  const [totp, setTotp] = useState<TotpCode | null>(null);
  const [pwVisible, setPwVisible] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  // 붙여 넣는 중인 백업코드 원문 — null 이면 입력 칸을 닫은 상태
  const [backupDraft, setBackupDraft] = useState<string | null>(null);
  // 이 창에서 저장한 뒤의 백업코드 상태 — 열린 계정(cred)을 바꾸면 원문을 다시 받아 열람 기록이 쌓이므로 따로 둔다
  const [savedBackup, setSavedBackup] = useState<Pick<Credential, 'hasBackupCodes' | 'backupCodesByApp'> | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 지금 열린 계정 id — 백업코드 응답이 늦게 와서 그사이 다른 계정을 열었으면 버리는 데 쓴다
  const currentId = useRef<number | null>(null);
  // 화면은 마지막 계정으로 그린다 — 닫혀도(cred → null) 흐려지는 동안 이름 · 아이디가 그대로 보이게.
  // 원문 · TOTP 를 받고 지우는 아래 effect 는 실제 cred 를 따른다 (닫는 순간 원문은 지워진다)
  const shown = useLastValue(cred);
  // 열어 둔 사이 보관함이 다시 잠겼는지 — 잠기면 평문(비밀번호 · TOTP · 백업코드)을 지우고 더 받지 않는다
  const [relocked, setRelocked] = useState(false);
  const { errors, setErrors, clearError, reset } = useFormErrors();

  // 모달이 바뀌면 원문을 새로 받아오고 비밀번호는 다시 가린다
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 선택된 자격증명 변경 시 표시 상태 초기화
    setPwVisible(false);
    setSecret(null);
    setBackupCodes(null);
    setBackupDraft(null);
    setSavedBackup(null);
    setRelocked(false);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    currentId.current = cred?.id ?? null;
    if (!cred) return;
    // 닫고 바로 다른 계정을 열었을 때 이전 계정의 원문이 늦게 와서 새 계정 칸에 들어가지 않게 한다
    let active = true;
    let watch: ReturnType<typeof setInterval> | undefined;
    const vaultAtSend = !!getVaultToken();
    revealCredential(cred.id)
      .then((s) => {
        if (!active) return;
        // 마스터 잠금을 쓰는 경우(보낼 때나 받을 때 잠금 해제 토큰이 있음)만 — 자동 잠금 · 「지금 잠그기」 로 토큰이 사라지면 평문을 버린다.
        // 응답이 오는 사이 이미 잠겼으면 받은 평문을 화면에 두지 않는다
        const usesVault = vaultAtSend || !!getVaultToken();
        if (usesVault && !getVaultToken()) {
          setRelocked(true);
          return;
        }
        setSecret(s);
        if (!usesVault) return;
        watch = setInterval(() => {
          if (getVaultToken()) return;
          clearInterval(watch);
          setRelocked(true);
          setSecret(null);
          setBackupCodes(null);
          setBackupDraft(null);
          setTotp(null);
          setPwVisible(false);
        }, 1000);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (watch) clearInterval(watch);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [cred]);

  // 2FA 계정이면 현재 TOTP 코드를 받아 1초마다 카운트다운하고, 남은 시간이 끝나는 때에 한 번만 다시 받는다.
  // 재요청을 상태 갱신 함수 안에서 하면 응답이 올 때까지 1초마다 · 개발 모드에선 두 번씩 불려 열람 기록이 여러 줄 쌓인다
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 선택된 자격증명 변경 시 TOTP 코드 초기화
    setTotp(null);
    if (!cred?.has2fa || relocked) return;
    let active = true;
    let next: ReturnType<typeof setTimeout> | undefined;
    const fetchCode = () =>
      getTotp(cred.id)
        .then((t) => {
          if (!active) return;
          setTotp(t);
          next = setTimeout(fetchCode, Math.max(1, t.remaining) * 1000);
        })
        .catch(() => {});
    fetchCode();
    const iv = setInterval(() => {
      setTotp((prev) => (prev && prev.remaining > 0 ? { ...prev, remaining: prev.remaining - 1 } : prev));
    }, 1000);
    return () => {
      active = false;
      clearInterval(iv);
      if (next) clearTimeout(next);
    };
  }, [cred, relocked]);

  // 백업코드 원문 · 입력 중인 초안이 보이는 동안 보관함이 잠기면 지운다 — 잠긴 뒤 「보기」 로 다시 풀어 연 코드도 감시한다
  const draftOpen = backupDraft !== null;
  useEffect(() => {
    if ((!backupCodes && !draftOpen) || !getVaultToken()) return;
    const iv = setInterval(() => {
      if (getVaultToken()) return;
      setBackupCodes(null);
      setBackupDraft(null);
    }, 1000);
    return () => clearInterval(iv);
  }, [backupCodes, draftOpen]);

  if (!shown) return null;

  // 비밀번호 표시/숨김 토글 — 표시 시 설정한 시간 뒤 자동 숨김 예약(설정이 '없음'이면 예약 안 함)
  function handleTogglePw() {
    setPwVisible((v) => {
      const next = !v;
      if (hideTimer.current) clearTimeout(hideTimer.current);
      const ms = pwAutoHideMs(pwAutoHide);
      if (next && ms) hideTimer.current = setTimeout(() => setPwVisible(false), ms);
      return next;
    });
  }

  // 백업코드 입력 칸 열기
  function startBackupDraft() {
    reset();
    setBackupDraft('');
  }

  // 백업코드 저장(기존 덮어씀) — 대상 사이트가 준 복구 코드를 한 줄에 하나씩 붙여 넣은 것
  async function handleSaveBackup() {
    if (!cred || backupBusy || backupDraft === null) return;
    const codes = backupDraft
      .split(/\r?\n/)
      .map((c) => c.trim())
      .filter(Boolean);
    if (!codes.length) {
      setErrors({ backup: '백업코드를 한 줄에 하나씩 입력하세요.' });
      return;
    }
    setBackupBusy(true);
    const id = cred.id;
    try {
      const updated = await saveBackupCodes(id, codes);
      // 목록은 창을 닫았어도 새로 받는다 — 다시 열었을 때 옛 상태(코드 없음 · 교체 경고)가 보이지 않게
      onChanged();
      notify.success('백업코드를 저장했습니다.');
      if (currentId.current !== id) return;
      setBackupDraft(null);
      setBackupCodes(null);
      setSavedBackup({ hasBackupCodes: updated.hasBackupCodes, backupCodesByApp: updated.backupCodesByApp });
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setBackupBusy(false);
    }
  }

  // 저장된 백업코드 조회
  async function handleViewBackup() {
    if (!cred || backupBusy) return;
    setBackupBusy(true);
    const id = cred.id;
    const vaultAtSend = !!getVaultToken();
    try {
      const r = await getBackupCodes(id);
      if (currentId.current !== id) return;
      // 응답이 오는 사이 보관함이 잠겼으면 받은 코드를 화면에 두지 않는다
      if (vaultAtSend && !getVaultToken()) return;
      setBackupCodes(r.codes);
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setBackupBusy(false);
    }
  }

  const hasBackup = savedBackup?.hasBackupCodes ?? shown.hasBackupCodes;
  const backupByApp = savedBackup?.backupCodesByApp ?? shown.backupCodesByApp;
  const pw = secret?.password ?? '';
  const maskedPw = '•'.repeat(Math.min(pw.length || 8, 16));
  const totpTone = totp && totp.remaining <= 5 ? 'danger' : 'green';

  const header = (
    <div className="flex items-start gap-3 px-5 py-4 border-b border-border-subtle">
      <ServiceTile name={shown.name} size="lg" />
      <div className="flex-1 min-w-0">
        <div className="text-[1.25rem] font-bold leading-tight text-primary truncate">{shown.name}</div>
        <div className="text-[0.78rem] text-muted mt-1 truncate">
          {shown.url ?? '—'} · {shown.category}
        </div>
      </div>
      <IconButton label="닫기" variant="bordered" size="lg" onClick={onClose} disabled={backupBusy}>
        <IconClose width={16} height={16} />
      </IconButton>
    </div>
  );

  return (
    <Modal
      // 백업코드를 적는 동안은 입력 창 — Esc 로 닫혀 적은 코드가 사라지지 않게
      form={backupDraft !== null}
      closeDisabled={backupBusy}
      open={!!cred}
      onClose={onClose}
      title={shown.name}
      header={header}
      size="sm"
      footer={
        <>
          <Button variant="danger" className="mr-auto" onClick={onDelete} disabled={backupBusy}>
            삭제
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={backupBusy}>
            닫기
          </Button>
          <Button variant="ghost" onClick={onEdit} disabled={backupBusy}>
            수정
          </Button>
        </>
      }
    >
      <div className="flex flex-col">
        {/* 아이디 */}
        <DetailRow label="아이디">
          <span className="text-[0.9375rem] text-primary truncate">{shown.username}</span>
          <Button variant="ghost" onClick={() => copyToClipboard(shown.username)}>
            <IconCopy />
            복사
          </Button>
        </DetailRow>

        {/* 비밀번호 — 복사는 이 창에서 유일한 주 버튼 */}
        <DetailRow label="비밀번호">
          <span
            className={`text-[0.9375rem] truncate ${pwVisible ? 'text-primary font-mono' : 'tracking-[0.25em] text-muted'}`}
          >
            {pwVisible ? pw : maskedPw}
          </span>
          <IconButton
            label={pwVisible ? '비밀번호 숨김' : '비밀번호 표시'}
            variant="bordered"
            size="lg"
            onClick={handleTogglePw}
            disabled={!secret}
          >
            <IconEye />
          </IconButton>
          <Button onClick={() => copyToClipboard(pw)} disabled={!secret}>
            <IconCopy />
            복사
          </Button>
        </DetailRow>

        {/* 2FA — 실시간 6자리 코드 + 남은 시간 */}
        {shown.has2fa && (
          <DetailRow label="2FA 코드 (TOTP)">
            <span className="text-[1.625rem] leading-[1.1] tracking-[0.08em] text-primary tabular-nums">
              {totp ? totp.code : '••••••'}
            </span>
            {totp && (
              <span className="flex items-center gap-2">
                <span className="block w-24 h-0.75 bg-elevated">
                  <span
                    className={`block h-full transition-[width] duration-1000 ease-linear ${totpTone === 'danger' ? 'bg-danger' : 'bg-accent'}`}
                    style={{ width: `${(totp.remaining / (totp.period || 30)) * 100}%` }}
                  />
                </span>
                <span className={`text-[0.72rem] tabular-nums ${totpTone === 'danger' ? 'text-danger' : 'text-muted'}`}>
                  {totp.remaining}초
                </span>
              </span>
            )}
            <Button variant="ghost" onClick={() => totp && copyToClipboard(totp.code)} disabled={!totp}>
              <IconCopy />
              복사
            </Button>
          </DetailRow>
        )}

        {/* 2FA 백업코드 — 대상 사이트가 준 분실 대비 복구 코드를 붙여 넣어 보관.
            문자 · 보안 키 2FA 사이트도 복구 코드를 주므로 TOTP 저장 여부(has2fa)와 상관없이 보인다 */}
        {backupDraft !== null ? (
          <div className="py-3 border-b border-border-subtle">
            <Field
              label="2FA 백업코드 — 사이트에서 받은 복구 코드를 한 줄에 하나씩 붙여 넣습니다"
              required
              error={errors.backup}
            >
              {/* 맞춤법 검사가 켜진 브라우저는 입력 글자를 외부 검사 서비스로 보낼 수 있어 끈다 */}
              <textarea
                className="input input-mono min-h-32"
                value={backupDraft}
                onChange={(e) => {
                  setBackupDraft(e.target.value);
                  clearError('backup');
                }}
                placeholder={'1234 5678\n2345 6789'}
                spellCheck={false}
                autoComplete="off"
                readOnly={backupBusy}
                autoFocus
              />
            </Field>
            <div className="flex gap-2 mt-2">
              <Button
                variant="ghost"
                size="sm"
                className="flex-1"
                onClick={() => setBackupDraft(null)}
                disabled={backupBusy}
              >
                취소
              </Button>
              <Button size="sm" className="flex-1" onClick={handleSaveBackup} disabled={backupBusy}>
                저장
              </Button>
            </div>
          </div>
        ) : backupCodes ? (
          <div className="py-3 border-b border-border-subtle">
            <span className="text-[0.75rem] text-muted">2FA 백업코드</span>
            <div className="grid grid-cols-2 gap-1.5 mt-2 border border-border rounded-ui p-3">
              {backupCodes.map((code) => (
                <span key={code} className="font-mono text-[0.8rem] text-primary tracking-[0.08em] text-center py-0.5">
                  {code}
                </span>
              ))}
            </div>
            <div className="flex gap-2 mt-2">
              <Button
                variant="ghost"
                size="sm"
                className="flex-1"
                onClick={() => copyToClipboard(backupCodes.join('\n'))}
              >
                전체 복사
              </Button>
              <Button variant="ghost" size="sm" className="flex-1" onClick={startBackupDraft} disabled={backupBusy}>
                수정
              </Button>
            </div>
          </div>
        ) : (
          <DetailRow label="2FA 백업코드">
            <span className="text-[0.84rem] text-muted">
              {hasBackup ? '백업코드가 저장되어 있습니다.' : '저장된 백업코드가 없습니다.'}
            </span>
            {hasBackup ? (
              <Button variant="ghost" size="sm" onClick={handleViewBackup} disabled={backupBusy}>
                보기
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={startBackupDraft} disabled={backupBusy}>
                입력
              </Button>
            )}
          </DetailRow>
        )}
        {/* 옛 「생성」 기능이 만든 코드 — 사이트가 모르는 코드라 2FA 기기를 잃으면 쓸 수 없다 */}
        {hasBackup && backupByApp && backupDraft === null && (
          <p className="text-[0.78rem] text-danger py-2 border-b border-border-subtle">
            이 백업코드는 생활모아가 만든 코드라 사이트에서 쓸 수 없습니다. 사이트에서 받은 복구 코드로 바꿔 주세요.
          </p>
        )}

        {/* 메모 */}
        <div className="flex flex-col gap-0.5 py-3">
          <span className="text-[0.75rem] text-muted">메모</span>
          <span className="text-[0.875rem] text-secondary leading-normal">{shown.memo || '—'}</span>
        </div>

        <div className="flex items-center gap-1.5 text-[0.72rem] text-muted [&_svg]:w-3 [&_svg]:h-3">
          <IconClock />이 창을 열면 열람이 기록됩니다 · 수정일 {isoDate(shown.updatedAt)}
        </div>
      </div>
    </Modal>
  );
}
