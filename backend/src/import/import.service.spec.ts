import { BadRequestException } from '@nestjs/common';
import { CryptoService } from '@leejinyoung-kr/core-security';
import { ImportService } from './import.service';
import { cryptoOptions } from '../crypto/crypto-options';
import { cipherContext, exportContext } from '../crypto/crypto-fields';
import type { AuthUser } from '../auth/auth-user';
import { v1Encrypt } from '../../test/v1-cipher';

const LEGACY = 'legacy-credential-secret-0123456789abcdef';

// 계정 백업 JSON 복원 — 백업 암호문을 풀어 복원하는 사용자의 저장 문맥으로 다시 암호화하는지,
// 풀리지 않는 행(다른 계정·없는 키·손상)을 넣지 않고 오류로 돌려주는지 검증한다
describe('ImportService (계정 복원)', () => {
  const crypto = new CryptoService(cryptoOptions());
  const me: AuthUser = {
    id: 1,
    email: 'tester@example.com',
    name: 't',
    picture: '',
  };
  const PW = 'credential.password_enc' as const;
  const TOTP = 'credential.totp_enc' as const;
  // 계정 JSON 백업(export.credentialsJson)이 담는 암호문 — 이메일 문맥
  const backup = (
    plain: string,
    email = me.email,
    field: typeof PW | typeof TOTP = PW,
  ) => crypto.encrypt(plain, exportContext(field, email));

  let created: any[];
  let existingRows: any[];
  const prisma: any = {
    credential: {
      // 멱등성 dedup 용 — 기존 계정 (name|username) 조회
      findMany: jest.fn(async () => existingRows),
      createMany: jest.fn(async ({ data }: any) => {
        created.push(...data);
        return { count: data.length };
      }),
    },
    $transaction: jest.fn((fn: (tx: any) => Promise<unknown>) => fn(prisma)),
  };
  const svc = (c: CryptoService = crypto) => new ImportService(prisma, c);
  const buf = (obj: any) => Buffer.from(JSON.stringify(obj), 'utf8');
  // 저장된 암호문을 복원한 사용자의 문맥으로 푼다
  const stored = (
    enc: string,
    userId = me.id,
    field: typeof PW | typeof TOTP = PW,
  ) => crypto.decrypt(enc, cipherContext(field, userId));

  beforeEach(() => {
    created = [];
    existingRows = [];
    jest.clearAllMocks();
  });

  it('깨진 JSON 거부', async () => {
    await expect(
      svc().restoreCredentials(me, Buffer.from('{not json', 'utf8')),
    ).rejects.toThrow(BadRequestException);
  });

  it('빈 배열/credentials 누락 거부', async () => {
    await expect(
      svc().restoreCredentials(me, buf({ credentials: [] })),
    ).rejects.toThrow(BadRequestException);
    await expect(svc().restoreCredentials(me, buf({}))).rejects.toThrow(
      BadRequestException,
    );
  });

  it('계정 JSON 백업 복원 — 저장 문맥(사용자 id)으로 다시 암호화 + 기본 카테고리', async () => {
    const res = await svc().restoreCredentials(
      me,
      buf({
        credentials: [
          {
            name: 'GitHub',
            username: 'me',
            password_enc: backup('pw!'),
            totp_enc: backup('JBSW', me.email, TOTP),
          },
        ],
      }),
    );
    expect(res).toEqual({ imported: 1, skipped: 0, errors: [] });
    expect(created[0]).toMatchObject({
      user_id: 1,
      name: 'GitHub',
      category: '기타',
    });
    expect(stored(created[0].password_enc)).toBe('pw!');
    expect(stored(created[0].totp_enc, me.id, TOTP)).toBe('JBSW');
  });

  it('DB 를 다시 만들어 사용자 id 가 바뀌어도 같은 계정(이메일)이면 복원된다', async () => {
    const reborn: AuthUser = { ...me, id: 7, email: 'Tester@Example.com' };
    const res = await svc().restoreCredentials(
      reborn,
      buf([{ name: 'A', username: 'u', password_enc: backup('pw') }]),
    );
    expect(res.imported).toBe(1);
    expect(stored(created[0].password_enc, 7)).toBe('pw');
  });

  it('다른 계정의 백업은 복원되지 않는다 — 넣지 않고 오류로 돌려준다', async () => {
    const res = await svc().restoreCredentials(
      me,
      buf([
        {
          name: 'Other',
          username: 'u',
          password_enc: backup('pw', 'someone@else.com'),
        },
      ]),
    );
    expect(res).toMatchObject({ imported: 0, skipped: 1 });
    expect(res.errors[0]).toContain('복호화 실패');
    expect(prisma.credential.createMany).not.toHaveBeenCalled();
  });

  it('ZIP 백업의 원본 행(저장 문맥)도 같은 사용자면 복원된다', async () => {
    const raw = crypto.encrypt('zip-pw', cipherContext(PW, me.id));
    const res = await svc().restoreCredentials(
      me,
      buf([{ name: 'Z', username: 'u', password_enc: raw }]),
    );
    expect(res.imported).toBe(1);
    expect(stored(created[0].password_enc)).toBe('zip-pw');
  });

  it('v1(이전 포맷) 백업은 CREDENTIAL_SECRET 이 있을 때만 복원되고, 현재 키로 다시 암호화된다', async () => {
    const withLegacy = new CryptoService({
      ...cryptoOptions(),
      legacySecret: LEGACY,
    });
    const file = buf([
      { name: 'Old', username: 'u', password_enc: v1Encrypt('old-pw', LEGACY) },
    ]);

    const ok = await svc(withLegacy).restoreCredentials(me, file);
    expect(ok.imported).toBe(1);
    expect(created[0].password_enc).toMatch(/^v2:test:/);
    expect(stored(created[0].password_enc)).toBe('old-pw');

    created = [];
    const no = await svc().restoreCredentials(me, file);
    expect(no).toMatchObject({ imported: 0, skipped: 1 });
    expect(no.errors[0]).toContain('복호화 실패');
  });

  it('name/username/password_enc 누락 시 skip (createMany 미호출)', async () => {
    const res = await svc().restoreCredentials(
      me,
      buf([
        { username: 'me', password_enc: backup('x') }, // name 없음
        { name: 'X', password_enc: backup('x') }, // username 없음
        { name: 'Y', username: 'u' }, // enc 없음
      ]),
    );
    expect(res.imported).toBe(0);
    expect(res.skipped).toBe(3);
    expect(prisma.credential.createMany).not.toHaveBeenCalled();
  });

  it('평문/손상 암호문은 error 기록 + skip', async () => {
    const res = await svc().restoreCredentials(
      me,
      buf([{ name: 'Plain', username: 'u', password_enc: 'plaintext-pw' }]),
    );
    expect(res.imported).toBe(0);
    expect(res.skipped).toBe(1);
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0]).toContain('Plain');
  });

  it('2FA 암호문이 깨졌으면 행 전체를 오류로 — 조용히 2FA 없이 복원하지 않는다', async () => {
    const res = await svc().restoreCredentials(
      me,
      buf([
        {
          name: 'A',
          username: 'u',
          password_enc: backup('pw'),
          totp_enc: 'garbage',
        },
        {
          name: 'B',
          username: 'u',
          password_enc: backup('pw'),
          totp_enc: backup('T', 'someone@else.com', TOTP),
        },
        {
          name: 'C',
          username: 'u',
          password_enc: backup('pw'),
          totp_enc: null,
        },
      ]),
    );
    expect(res).toMatchObject({ imported: 1, skipped: 2 });
    expect(res.errors).toHaveLength(2);
    expect(created[0]).toMatchObject({ name: 'C', totp_enc: null });
  });

  it('래퍼 없는 배열 자체도 허용', async () => {
    const res = await svc().restoreCredentials(
      me,
      buf([{ name: 'A', username: 'u', password_enc: backup('x') }]),
    );
    expect(res.imported).toBe(1);
  });

  it('기존 계정과 (name|username) 중복이면 skip (멱등성)', async () => {
    existingRows = [{ name: 'GitHub', username: 'me' }];
    const res = await svc().restoreCredentials(
      me,
      buf([
        { name: 'GitHub', username: 'me', password_enc: backup('x') }, // 이미 존재 → skip
        { name: 'GitHub', username: 'other', password_enc: backup('x') }, // 신규 → 삽입
      ]),
    );
    expect(res.imported).toBe(1);
    expect(res.skipped).toBe(1);
    expect(created).toHaveLength(1);
    expect(created[0].username).toBe('other');
  });

  it('같은 파일 내 중복도 한 번만 삽입', async () => {
    const res = await svc().restoreCredentials(
      me,
      buf([
        { name: 'Dup', username: 'u', password_enc: backup('x') },
        { name: 'Dup', username: 'u', password_enc: backup('x') },
      ]),
    );
    expect(res.imported).toBe(1);
    expect(res.skipped).toBe(1);
  });

  // 예전에는 지운 계정까지 중복으로 봐서 백업에서 되살릴 수 없었다
  it('지운 계정은 중복 판정에 넣지 않는다', async () => {
    await svc().restoreCredentials(
      me,
      buf([{ name: 'A', username: 'u', password_enc: backup('x') }]),
    );
    expect(prisma.credential.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { user_id: 1, deleted_at: null },
      }),
    );
  });

  // 예전에는 null · 숫자 행에서 .trim() 이 터져 500 이 났다
  it('객체가 아니거나 글자가 아닌 값은 행 오류로 돌려준다', async () => {
    const res = await svc().restoreCredentials(
      me,
      buf([
        null,
        7,
        { name: 123, username: 'u', password_enc: backup('x') },
        { name: 'OK', username: 'u', password_enc: backup('x') },
      ]),
    );
    expect(res.imported).toBe(1);
    expect(res.skipped).toBe(3);
    expect(res.errors).toHaveLength(3);
  });

  // 열 한도를 넘는 값이 뒤쪽 묶음에 있으면 앞 묶음만 저장된 채 실패했다
  it('열 한도를 넘는 값은 행 오류로 막고, 저장은 한 트랜잭션으로 한다', async () => {
    const res = await svc().restoreCredentials(
      me,
      buf([
        { name: 'x'.repeat(101), username: 'u', password_enc: backup('x') },
        { name: 'OK', username: 'u', password_enc: backup('x') },
      ]),
    );
    expect(res.imported).toBe(1);
    expect(res.errors[0]).toContain('1행');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  // 예전에는 백업 · 복원 둘 다 백업코드를 빠뜨려 아무 경고 없이 사라졌다
  it('2FA 백업코드도 복원한다', async () => {
    const codes = JSON.stringify(['AAAA-BBBB']);
    await svc().restoreCredentials(
      me,
      buf([
        {
          name: 'A',
          username: 'u',
          password_enc: backup('x'),
          backup_codes_enc: crypto.encrypt(
            codes,
            exportContext('credential.backup_codes_enc', me.email),
          ),
        },
      ]),
    );
    expect(
      crypto.decrypt(
        created[0].backup_codes_enc,
        cipherContext('credential.backup_codes_enc', me.id),
      ),
    ).toBe(codes);
  });

  // 표시가 없는 옛 백업의 백업코드는 옛 「생성」 기능의 난수다 — 사이트 코드로 바꾸라고 알릴 수 있게 표시를 남긴다
  it('백업코드 출처 표시 — 없으면 앱이 만든 것, 있으면 그대로', async () => {
    const codes = crypto.encrypt(
      JSON.stringify(['1234']),
      exportContext('credential.backup_codes_enc', me.email),
    );
    await svc().restoreCredentials(
      me,
      buf([
        {
          name: 'Old',
          username: 'u',
          password_enc: backup('x'),
          backup_codes_enc: codes,
        },
        {
          name: 'New',
          username: 'u',
          password_enc: backup('x'),
          backup_codes_enc: codes,
          backup_codes_by_app: false,
        },
        { name: 'None', username: 'u', password_enc: backup('x') },
      ]),
    );
    expect(created.map((c: any) => c.backup_codes_by_app)).toEqual([
      true,
      false,
      false,
    ]);
  });
});
