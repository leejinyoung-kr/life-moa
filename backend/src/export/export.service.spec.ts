import { CryptoService } from '@leejinyoung-kr/core-security';
import { ExportService } from './export.service';
import { cryptoOptions } from '../crypto/crypto-options';
import { cipherContext, exportContext } from '../crypto/crypto-fields';

describe('ExportService — 계정 JSON 백업', () => {
  const crypto = new CryptoService(cryptoOptions());
  const me = { id: 1, email: 'tester@example.com', name: 't', picture: '' };
  const seal = (plain: string, field: Parameters<typeof cipherContext>[0]) =>
    crypto.encrypt(plain, cipherContext(field, me.id));

  // 예전에는 백업코드를 빼고 내보내 복원하면 아무 경고 없이 사라졌다
  it('2FA 백업코드도 이메일 문맥으로 다시 감싸 담는다', async () => {
    const codes = JSON.stringify(['AAAA-BBBB']);
    const prisma: any = {
      credential: {
        findMany: jest.fn().mockResolvedValue([
          {
            name: 'A',
            url: null,
            category: '기타',
            username: 'u',
            password_enc: seal('pw', 'credential.password_enc'),
            totp_enc: null,
            backup_codes_enc: seal(codes, 'credential.backup_codes_enc'),
            memo: null,
            created_at: new Date(),
          },
        ]),
      },
    };
    const svc = new ExportService(prisma, { log: jest.fn() } as any, crypto);
    const out = await svc.credentialsJson(me);
    const enc = out.credentials[0].backup_codes_enc;
    expect(enc).toBeTruthy();
    expect(
      crypto.decrypt(
        enc!,
        exportContext('credential.backup_codes_enc', me.email),
      ),
    ).toBe(codes);
  });
});
