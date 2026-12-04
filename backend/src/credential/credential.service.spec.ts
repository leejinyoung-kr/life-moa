import { BadRequestException, NotFoundException } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { CredentialService } from './credential.service';
import { CryptoService } from '@leejinyoung-kr/core-security';
import { cryptoOptions } from '../crypto/crypto-options';
import { cipherContext } from '../crypto/crypto-fields';

// 계정 보관함 — 비번/TOTP 암호화 저장·복호화·백업코드·엑셀 입출력 회귀 테스트.
// CryptoService 는 실제 사용(라운드트립 검증, test/setup-env.ts 의 CRYPTO_KEYS), Prisma/AccessLog 는 인메모리 가짜.
describe('CredentialService', () => {
  const crypto = new CryptoService(cryptoOptions());
  // 사용자 1 의 비밀번호 문맥
  const PW = cipherContext('credential.password_enc', 1);

  let store: any[];
  let seq: number;
  let prisma: any;
  let accessLog: any;
  const svc = () => new CredentialService(prisma, crypto, accessLog);

  beforeEach(() => {
    store = [];
    seq = 1;
    accessLog = { log: jest.fn() };
    prisma = {
      credential: {
        findMany: jest.fn(async ({ where }: any) =>
          store.filter(
            (r) => r.user_id === where.user_id && r.deleted_at == null,
          ),
        ),
        findFirst: jest.fn(
          async ({ where }: any) =>
            store.find(
              (r) =>
                r.id === where.id &&
                r.user_id === where.user_id &&
                r.deleted_at == null,
            ) ?? null,
        ),
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: seq++,
            deleted_at: null,
            updated_at: new Date(),
            backup_codes_enc: null,
            totp_enc: null,
            ...data,
          };
          store.push(row);
          return row;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const row = store.find((r) => r.id === where.id);
          Object.assign(row, data);
          row.updated_at = new Date();
          return row;
        }),
        createMany: jest.fn(async ({ data }: any) => {
          for (const d of data)
            store.push({
              id: seq++,
              deleted_at: null,
              updated_at: new Date(),
              backup_codes_enc: null,
              ...d,
            });
          return { count: data.length };
        }),
      },
    };
  });

  it('create: 비번 암호화 저장 + toDto 는 원문 숨김', async () => {
    const res = await svc().create(1, {
      name: 'GitHub',
      category: 'dev',
      username: 'me',
      password: 'p@ss',
    });
    expect(res).not.toHaveProperty('password');
    expect(res.has2fa).toBe(false);
    expect(store[0].password_enc).toMatch(/^v2:test:/);
    expect(crypto.decrypt(store[0].password_enc, PW)).toBe('p@ss');
    expect(store[0].password_changed_at).toBeInstanceOf(Date);
  });

  it('reveal: 복호화된 비번/TOTP 반환 + 감사 로그 기록', async () => {
    await svc().create(1, {
      name: 'A',
      category: 'c',
      username: 'u',
      password: 'secret',
      totp: 'JBSWY3DPEHPK3PXP',
    });
    const out = await svc().reveal(1, 1);
    expect(out.password).toBe('secret');
    expect(out.totp).toBe('JBSWY3DPEHPK3PXP');
    expect(accessLog.log).toHaveBeenCalledWith(
      1,
      'cred_reveal',
      expect.objectContaining({ id: 1 }),
      undefined,
    );
  });

  it('reveal: 타인/없는 항목은 NotFound', async () => {
    await svc().create(1, {
      name: 'A',
      category: 'c',
      username: 'u',
      password: 'x',
    });
    await expect(svc().reveal(2, 1)).rejects.toThrow(NotFoundException);
  });

  it('totpCode: otpauth:// URI 에서 secret 추출해 6자리 생성', async () => {
    const uri = 'otpauth://totp/Acme:me?secret=JBSWY3DPEHPK3PXP&issuer=Acme';
    await svc().create(1, {
      name: 'A',
      category: 'c',
      username: 'u',
      password: 'x',
      totp: uri,
    });
    const out = await svc().totpCode(1, 1);
    expect(out.code).toMatch(/^\d{6}$/);
    expect(out.period).toBe(30);
  });

  // 예전에는 URI 의 period · digits · algorithm 을 버리고 기본값(30초 · 6자리)으로 만들어 사이트와 맞지 않았다
  it('totpCode: otpauth:// URI 의 주기 · 자릿수를 따른다', async () => {
    const uri =
      'otpauth://totp/Acme:me?secret=JBSWY3DPEHPK3PXP&period=60&digits=8&algorithm=SHA256';
    await svc().create(1, {
      name: 'A',
      category: 'c',
      username: 'u',
      password: 'x',
      totp: uri,
    });
    const out = await svc().totpCode(1, 1);
    expect(out.code).toMatch(/^\d{8}$/);
    expect(out.period).toBe(60);
    expect(out.remaining).toBeLessThanOrEqual(60);
  });

  it('totpCode: HOTP · 지원하지 않는 설정이면 틀린 코드 대신 BadRequest', async () => {
    await svc().create(1, {
      name: 'A',
      category: 'c',
      username: 'u',
      password: 'x',
      totp: 'otpauth://hotp/Acme:me?secret=JBSWY3DPEHPK3PXP&counter=1',
    });
    await svc().create(1, {
      name: 'B',
      category: 'c',
      username: 'u',
      password: 'x',
      totp: 'otpauth://totp/Acme:me?secret=JBSWY3DPEHPK3PXP&algorithm=MD5',
    });
    await expect(svc().totpCode(1, 1)).rejects.toThrow(BadRequestException);
    await expect(svc().totpCode(1, 2)).rejects.toThrow(BadRequestException);
  });

  // 1 ~ 2초 주기를 받으면 상세 창이 회차마다 코드를 다시 받아 분당 20회 제한에 걸리고 만료된 코드가 남았다
  it('totpCode: 15초보다 짧은 주기는 BadRequest', async () => {
    await svc().create(1, {
      name: 'A',
      category: 'c',
      username: 'u',
      password: 'x',
      totp: 'otpauth://totp/Acme:me?secret=JBSWY3DPEHPK3PXP&period=2',
    });
    await expect(svc().totpCode(1, 1)).rejects.toThrow(BadRequestException);
  });

  it('totpCode: 2FA 없으면 BadRequest', async () => {
    await svc().create(1, {
      name: 'A',
      category: 'c',
      username: 'u',
      password: 'x',
    });
    await expect(svc().totpCode(1, 1)).rejects.toThrow(BadRequestException);
  });

  // 예전에는 앱이 난수를 만들어 저장해, 사이트가 모르는 코드라 2FA 기기를 잃었을 때 쓸 수 없었다 — 사이트 코드를 붙여 넣는다
  it('백업코드: 붙여 넣은 코드 → 암호화 저장 → reveal 라운드트립 (빈 줄 · 공백 · 중복 제외)', async () => {
    await svc().create(1, {
      name: 'A',
      category: 'c',
      username: 'u',
      password: 'x',
    });
    store[0].backup_codes_by_app = true;
    const dto = await svc().saveBackupCodes(1, 1, [
      ' 1234 5678 ',
      '',
      '2345 6789',
      '1234 5678',
    ]);
    expect(dto).toMatchObject({
      hasBackupCodes: true,
      backupCodesByApp: false,
    });
    expect(store[0].backup_codes_enc).not.toContain('1234');
    const revealed = await svc().revealBackupCodes(1, 1);
    expect(revealed.codes).toEqual(['1234 5678', '2345 6789']);
  });

  it('백업코드: 빈 목록이면 BadRequest', async () => {
    await svc().create(1, {
      name: 'A',
      category: 'c',
      username: 'u',
      password: 'x',
    });
    await expect(svc().saveBackupCodes(1, 1, [' ', ''])).rejects.toThrow(
      BadRequestException,
    );
  });

  it('백업코드: 옛 「생성」 코드면 목록 DTO 가 알린다', async () => {
    await svc().create(1, {
      name: 'A',
      category: 'c',
      username: 'u',
      password: 'x',
    });
    Object.assign(store[0], {
      backup_codes_enc: 'enc',
      backup_codes_by_app: true,
    });
    const dto = await svc().findOne(1, 1);
    expect(dto.backupCodesByApp).toBe(true);
  });

  it('update: 새 비번 주면 재암호화 + 회전일 갱신', async () => {
    await svc().create(1, {
      name: 'A',
      category: 'c',
      username: 'u',
      password: 'old',
    });
    const before = store[0].password_changed_at.getTime();
    await new Promise((r) => setTimeout(r, 5));
    await svc().update(1, 1, { password: 'new' });
    expect(crypto.decrypt(store[0].password_enc, PW)).toBe('new');
    expect(store[0].password_changed_at.getTime()).toBeGreaterThanOrEqual(
      before,
    );
  });

  it('importExcel: 필수값 누락 행은 error, 정상 행만 imported', async () => {
    const buf = await buildExcel([
      { 서비스명: 'A', 카테고리: 'c', 아이디: 'u', 비밀번호: 'p1' },
      { 서비스명: '', 카테고리: 'c', 아이디: 'u', 비밀번호: 'p2' },
    ]);
    const res = await svc().importExcel(1, buf);
    expect(res.imported).toBe(1);
    expect(res.failed).toBe(1);
    expect(crypto.decrypt(store[0].password_enc, PW)).toBe('p1');
  });

  it('export → import 라운드트립: 평문 비번 보존', async () => {
    await svc().create(1, {
      name: 'A',
      category: 'c',
      username: 'u',
      password: 'roundtrip!',
    });
    const out = await svc().exportExcel(1);
    store.length = 0;
    const res = await svc().importExcel(1, out);
    expect(res.imported).toBe(1);
    expect(crypto.decrypt(store[0].password_enc, PW)).toBe('roundtrip!');
  });

  // 예전에는 모든 칸을 trim 해 앞뒤 공백이 비밀번호의 일부면 다른 비밀번호가 저장됐다
  it('export → import 라운드트립: 비밀번호 앞뒤 공백도 보존', async () => {
    await svc().create(1, {
      name: 'A',
      category: 'c',
      username: 'u',
      password: '  spaced pw ',
    });
    const out = await svc().exportExcel(1);
    store.length = 0;
    await svc().importExcel(1, out);
    expect(crypto.decrypt(store[0].password_enc, PW)).toBe('  spaced pw ');
  });

  it('importExcel: 공백뿐인 비밀번호는 누락으로 본다', async () => {
    const buf = await buildExcel([
      { 서비스명: 'A', 카테고리: 'c', 아이디: 'u', 비밀번호: '   ' },
    ]);
    const res = await svc().importExcel(1, buf);
    expect(res.failed).toBe(1);
  });

  // 행 번호만 큰 드문 파일이 마지막 행 번호까지 도는 것을 막는다
  it('importExcel: 행이 너무 많으면 400', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('계정');
    ws.addRow(['서비스명', '카테고리', '아이디', '비밀번호']);
    ws.getRow(6000).values = ['A', 'c', 'u', 'p'];
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    await expect(svc().importExcel(1, buf)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('exportExcel: 전 계정 평문 내보내기는 열람 기록을 남긴다', async () => {
    await svc().exportExcel(1);
    expect(accessLog.log).toHaveBeenCalledWith(
      1,
      'data_export',
      expect.objectContaining({ name: 'export:credentials-xlsx' }),
      undefined,
    );
  });
});

// 헤더 + 행으로 .xlsx 버퍼 생성 (importExcel 입력용)
async function buildExcel(rows: Record<string, string>[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('계정');
  const headers = [
    '서비스명',
    'URL',
    '카테고리',
    '아이디',
    '비밀번호',
    '2FA',
    '메모',
  ];
  ws.addRow(headers);
  for (const r of rows) ws.addRow(headers.map((h) => r[h] ?? ''));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
