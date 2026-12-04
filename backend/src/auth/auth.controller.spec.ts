import { AuthController } from './auth.controller';

describe('AuthController — 계정 삭제', () => {
  // 사용자 삭제가 파일 행을 함께 지우면 B2 원본 키를 잃어 버킷에 원본이 남았다
  it('파일 키를 먼저 모으고, 계정을 지운 뒤 B2 원본을 정리한다', async () => {
    const order: string[] = [];
    const authService = {
      deleteAccount: jest.fn(() => {
        order.push('delete');
        return Promise.resolve({ ok: true });
      }),
    };
    const files = {
      objectKeysOf: jest.fn(() => {
        order.push('keys');
        return Promise.resolve(['users/1/a.pdf']);
      }),
      purgeObjects: jest.fn(() => {
        order.push('purge');
        return Promise.resolve(1);
      }),
    };
    const ctrl = new AuthController(authService as any, files as any);

    await expect(
      ctrl.deleteAccount({ id: 1, email: 'e', name: 'n', picture: '' }),
    ).resolves.toEqual({ ok: true });
    expect(order).toEqual(['keys', 'delete', 'purge']);
    expect(files.purgeObjects).toHaveBeenCalledWith(1, ['users/1/a.pdf']);
  });
});
