import { beforeEach, describe, expect, it, vi } from 'vitest';

// 잠금 해제 요청 — 동시에 들어온 423 들이 창 하나의 결과를 같이 받는다
describe('requestVaultUnlock', () => {
  beforeEach(() => vi.resetModules());

  // 예전에는 두 번째 요청이 대기 중인 첫 요청을 덮어써, 비밀번호를 맞게 넣어도 첫 요청이 끝나지 않았다
  it('동시에 두 번 부르면 창은 한 번 띄우고 둘 다 같은 결과를 받는다', async () => {
    const vault = await import('../../lib/vault');
    let resolveUnlock!: (ok: boolean) => void;
    const handler = vi.fn(
      () =>
        new Promise<boolean>((r) => {
          resolveUnlock = r;
        }),
    );
    vault.registerVaultUnlock(handler);

    const a = vault.requestVaultUnlock();
    const b = vault.requestVaultUnlock();
    resolveUnlock(true);

    await expect(Promise.all([a, b])).resolves.toEqual([true, true]);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  // 예전에는 창이 뜬 채 페이지를 떠나 창이 사라지면 대기가 끝나지 않아, 새로고침 전까지 잠금 해제 창이 다시 뜨지 않았다
  it('대기 중에 창이 사라지면 실패로 끝내고, 다음 요청은 새 창을 띄운다', async () => {
    const vault = await import('../../lib/vault');
    vault.registerVaultUnlock(() => new Promise<boolean>(() => {})); // 답하지 않은 채 사라질 창
    const waiting = vault.requestVaultUnlock();

    vault.registerVaultUnlock(null);
    await expect(waiting).resolves.toBe(false);

    const next = vi.fn(async () => true);
    vault.registerVaultUnlock(next);
    await expect(vault.requestVaultUnlock()).resolves.toBe(true);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('끝난 뒤 다시 부르면 창을 다시 띄운다', async () => {
    const vault = await import('../../lib/vault');
    const handler = vi.fn(async () => false);
    vault.registerVaultUnlock(handler);

    await vault.requestVaultUnlock();
    await vault.requestVaultUnlock();

    expect(handler).toHaveBeenCalledTimes(2);
  });
});
