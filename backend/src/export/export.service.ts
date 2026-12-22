import { Injectable } from '@nestjs/common';
import AdmZip from 'adm-zip';
import { CryptoService } from '@leejinyoung-kr/core-security';
import { PrismaService } from '../prisma/prisma.service';
import { AccessLogService } from '../access-log/access-log.service';
import type { ClientInfo } from '@leejinyoung-kr/core-logging';
import type { AuthUser } from '../auth/auth-user';
import {
  cipherContext,
  exportContext,
  type CipherField,
} from '../crypto/crypto-fields';

@Injectable()
export class ExportService {
  constructor(
    private prisma: PrismaService,
    private accessLog: AccessLogService,
    private crypto: CryptoService,
  ) {}

  // 계정 보관함 JSON 백업 — 비밀번호/TOTP/백업코드는 평문으로 풀지 않고 암호문으로 담는다.
  // 저장 암호문은 사용자 id 문맥에 묶여 있어(DB 를 다시 만들면 id 가 바뀜) 계정 이메일 문맥으로 다시 감싼다
  // → 같은 계정으로, 이 서버의 암호화 키가 남아 있는 동안 복원된다(import.service)
  async credentialsJson(user: AuthUser, client?: ClientInfo) {
    await this.accessLog.log(
      user.id,
      'data_export',
      { type: 'account', id: user.id, name: 'export:credentials' },
      client,
    );
    const rows = await this.prisma.credential.findMany({
      where: { user_id: user.id, deleted_at: null },
      orderBy: { id: 'asc' },
    });
    const rewrap = (enc: string, field: CipherField) =>
      this.crypto.encrypt(
        this.crypto.decrypt(enc, cipherContext(field, user.id)),
        exportContext(field, user.email),
      );
    return {
      exportedAt: new Date().toISOString(),
      note: '비밀번호/TOTP/백업코드는 AES-256-GCM 암호문입니다. 같은 계정(이메일)으로, 이 서버의 암호화 키가 남아 있는 동안만 복원됩니다.',
      count: rows.length,
      credentials: rows.map((c) => ({
        name: c.name,
        url: c.url,
        category: c.category,
        username: c.username,
        password_enc: rewrap(c.password_enc, 'credential.password_enc'),
        totp_enc: c.totp_enc ? rewrap(c.totp_enc, 'credential.totp_enc') : null,
        backup_codes_enc: c.backup_codes_enc
          ? rewrap(c.backup_codes_enc, 'credential.backup_codes_enc')
          : null,
        backup_codes_by_app: c.backup_codes_by_app,
        memo: c.memo,
        createdAt: c.created_at.toISOString(),
      })),
    };
  }

  // 전체 데이터 백업 ZIP — 도메인별 JSON. 파일 보관함은 목록만(내용은 파일 보관함의 ZIP 받기).
  // 암호화 컬럼은 암호문 그대로 포함(복호화하지 않음). 설정의 마스터 잠금 해시는 복원에 쓰이지 않고
  // 파일이 새면 오프라인 대입으로 이어지므로 뺀다
  async backupZip(userId: number, client?: ClientInfo): Promise<Buffer> {
    await this.accessLog.log(
      userId,
      'data_export',
      { type: 'account', id: userId, name: 'export:backup' },
      client,
    );
    const where = { where: { user_id: userId, deleted_at: null } };
    const [
      transactions,
      savings,
      subscriptions,
      calendarEvents,
      notifications,
      categories,
      credentials,
      settings,
      recurringSchedules,
      transactionFavorites,
      netWorthSnapshots,
      investmentSummary,
      storageFolders,
      storageFiles,
    ] = await this.prisma.$transaction([
      this.prisma.transaction.findMany(where),
      this.prisma.saving.findMany(where),
      this.prisma.subscription.findMany(where),
      this.prisma.calendarEvent.findMany(where),
      this.prisma.notification.findMany({ where: { user_id: userId } }),
      this.prisma.category.findMany(), // 전역 공용 분류표 스냅샷 (user 무관)
      this.prisma.credential.findMany(where),
      this.prisma.userSettings.findUnique({
        where: { user_id: userId },
        omit: { master_lock_hash: true },
      }),
      this.prisma.recurringSchedule.findMany(where),
      this.prisma.transactionFavorite.findMany({ where: { user_id: userId } }),
      this.prisma.netWorthSnapshot.findMany({ where: { user_id: userId } }),
      this.prisma.investmentSummary.findUnique({ where: { user_id: userId } }),
      this.prisma.storageFolder.findMany(where),
      this.prisma.storageFile.findMany(where),
    ]);

    const zip = new AdmZip();
    const json = (v: unknown) =>
      Buffer.from(JSON.stringify(v, null, 2), 'utf8');

    // 도메인별 JSON
    const data: Record<string, unknown> = {
      transactions,
      savings,
      subscriptions,
      calendarEvents,
      notifications,
      categories,
      credentials,
      settings,
      recurringSchedules,
      transactionFavorites,
      netWorthSnapshots,
      investmentSummary,
      storageFolders,
      // 크기는 BigInt 라 JSON 으로 바꿀 수 있게 숫자로 (파일당 50MB 한도라 넘치지 않는다)
      storageFiles: storageFiles.map((f) => ({ ...f, size: Number(f.size) })),
    };
    for (const [name, rows] of Object.entries(data)) {
      zip.addFile(`data/${name}.json`, json(rows));
    }

    // 안내
    zip.addFile(
      'README.txt',
      Buffer.from(
        [
          '생활모아 데이터 백업',
          `생성: ${new Date().toISOString()}`,
          '',
          '- data/ : 도메인별 전체 데이터(JSON)',
          '- 파일 보관함은 목록만 있습니다. 파일 자체는 파일 보관함의 「ZIP 받기」 로 받으세요.',
          '- 계정 비밀번호는 AES-256-GCM 암호문(v2:<키ID>:...)으로 포함됩니다.',
          '  이 서버에 해당 키가 남아 있는 동안만 복호화할 수 있습니다. 계정 보관함 복원에는 계정 JSON 백업을 쓰세요.',
        ].join('\n'),
        'utf8',
      ),
    );

    return zip.toBuffer();
  }
}
