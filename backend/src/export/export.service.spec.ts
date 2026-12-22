import AdmZip from 'adm-zip';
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

describe('ExportService — 전체 백업 ZIP', () => {
  const rows: Record<string, any[]> = {
    recurringSchedule: [{ id: 1, title: '월세' }],
    transactionFavorite: [{ id: 2, title: '점심' }],
    netWorthSnapshot: [{ id: 3, month: '2026-11' }],
    storageFolder: [{ id: 4, name: '서류' }],
    storageFile: [{ id: 5, name: 'a.pdf', size: 123n }],
  };
  const one = { investmentSummary: { id: 6, total_krw: '1000' } };

  // 어느 표를 불러도 답하는 가짜 — 위에 없는 표는 빈 목록
  const calls: { table: string; args: any }[] = [];
  const fakePrisma = (): any =>
    new Proxy(
      { $transaction: (ops: Promise<unknown>[]) => Promise.all(ops) } as any,
      {
        get: (t, name: string) =>
          t[name] ?? {
            findMany: (args: any) => {
              calls.push({ table: name, args });
              return Promise.resolve(rows[name] ?? []);
            },
            findUnique: (args: any) => {
              calls.push({ table: name, args });
              return Promise.resolve((one as any)[name] ?? null);
            },
          },
      },
    );

  // 예전에는 화면이 「모든 데이터」 라고 안내하면서 자동이체 설정 · 즐겨찾기 등을 빠뜨렸다
  it('자동이체 설정 · 즐겨찾기 · 순자산 기록 · 투자 합계 · 파일 목록도 담는다', async () => {
    const svc = new ExportService(
      fakePrisma(),
      { log: jest.fn() } as any,
      {} as any,
    );
    const zip = new AdmZip(await svc.backupZip(1));
    const read = (name: string) => {
      const entry = zip.getEntry(`data/${name}.json`);
      return entry ? JSON.parse(entry.getData().toString('utf8')) : undefined;
    };
    expect(read('recurringSchedules')).toEqual(rows.recurringSchedule);
    expect(read('transactionFavorites')).toEqual(rows.transactionFavorite);
    expect(read('netWorthSnapshots')).toEqual(rows.netWorthSnapshot);
    expect(read('investmentSummary')).toEqual(one.investmentSummary);
    expect(read('storageFolders')).toEqual(rows.storageFolder);
    // 크기는 BigInt 라 그대로는 JSON 으로 바꿀 수 없다
    expect(read('storageFiles')).toEqual([{ id: 5, name: 'a.pdf', size: 123 }]);
    // 내 데이터만(분류표 category 는 공용), 마스터 잠금 해시는 빼고 읽는다
    for (const c of calls.filter((x) => x.table !== 'category'))
      expect([c.table, c.args.where.user_id]).toEqual([c.table, 1]);
    expect(calls.find((c) => c.table === 'userSettings')?.args.omit).toEqual({
      master_lock_hash: true,
    });
  });
});
