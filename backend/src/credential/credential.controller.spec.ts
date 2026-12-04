import { GUARDS_METADATA } from '@nestjs/common/constants';
import { CredentialController } from './credential.controller';
import { VaultGuard } from '../security/vault.guard';

// 원문을 보거나 바꾸는 계정 경로는 마스터 잠금(VaultGuard)을 거쳐야 한다
describe('CredentialController 마스터 잠금', () => {
  const guarded = (name: keyof CredentialController) =>
    (Reflect.getMetadata(
      GUARDS_METADATA,
      CredentialController.prototype[name],
    ) ?? []) as unknown[];

  // 예전에는 백업코드 저장 · 조회만 막고 삭제는 잠금 없이 됐다 — 이제 사이트의 실제 복구 코드라 삭제도 막는다
  it.each([
    'reveal',
    'totp',
    'saveBackupCodes',
    'revealBackupCodes',
    'clearBackupCodes',
  ] as const)('%s', (name) => {
    expect(guarded(name)).toContain(VaultGuard);
  });
});
