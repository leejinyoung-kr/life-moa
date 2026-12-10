import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Credential, Prisma } from '@prisma/client';
import * as ExcelJS from 'exceljs';
import { authenticator } from 'otplib';
import { PrismaService } from '../prisma/prisma.service';
import { CryptoService } from '@leejinyoung-kr/core-security';
import { cipherContext } from '../crypto/crypto-fields';
import { AccessLogService } from '../access-log/access-log.service';
import { parsePage } from '@leejinyoung-kr/core-common';
import type { ClientInfo } from '@leejinyoung-kr/core-logging';
import { CreateCredentialDto } from './dto/create-credential.dto';
import { QueryCredentialDto } from './dto/query-credential.dto';
import { UpdateCredentialDto } from './dto/update-credential.dto';

// 엑셀 내보내기/양식 공통 컬럼
const EXPORT_COLUMNS: { header: string; key: string; width: number }[] = [
  { header: '서비스명', key: 'name', width: 20 },
  { header: 'URL', key: 'url', width: 24 },
  { header: '카테고리', key: 'category', width: 12 },
  { header: '아이디', key: 'username', width: 24 },
  { header: '비밀번호', key: 'password', width: 20 },
  { header: '2FA', key: 'totp', width: 20 },
  { header: '메모', key: 'memo', width: 24 },
];
const REQUIRED_HEADERS = ['서비스명', '카테고리', '아이디', '비밀번호'];

// 엑셀 가져오기 행 상한 — 행 번호만 큰 드문 파일이 마지막 행 번호까지 도는 것을 막는다
const IMPORT_MAX_ROWS = 5000;

type TotpOptions = NonNullable<Parameters<typeof authenticator.clone>[0]>;
const TOTP_ALGORITHMS: Record<string, TotpOptions['algorithm']> = {
  SHA1: 'sha1' as TotpOptions['algorithm'],
  SHA256: 'sha256' as TotpOptions['algorithm'],
  SHA512: 'sha512' as TotpOptions['algorithm'],
};

// 저장된 2FA 값(시크릿 그대로 또는 otpauth:// URI) → 시크릿 + 생성 설정. HOTP · 지원하지 않는 설정은 틀린 코드를 보이지 않게 400
function parseTotp(raw: string): {
  secret: string;
  step: number;
  digits: number;
  algorithm: TotpOptions['algorithm'];
} {
  const value = raw.trim();
  const invalid = () =>
    new BadRequestException('지원하지 않는 2FA 설정입니다.');
  let secret = value;
  let step = 30;
  let digits = 6;
  let algorithm = TOTP_ALGORITHMS.SHA1;
  if (/^otpauth:\/\//i.test(value)) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw invalid();
    }
    if (url.hostname.toLowerCase() !== 'totp') throw invalid();
    const q = url.searchParams;
    secret = q.get('secret') ?? '';
    if (q.has('period')) step = Number(q.get('period'));
    if (q.has('digits')) digits = Number(q.get('digits'));
    if (q.has('algorithm')) {
      algorithm = TOTP_ALGORITHMS[(q.get('algorithm') ?? '').toUpperCase()];
    }
    // 주기 하한 15초 — 상세 창이 회차마다 코드를 다시 받으므로, 더 짧으면 열람 횟수 제한(분당 20회)에 걸린다
    if (
      !Number.isInteger(step) ||
      step < 15 ||
      step > 300 ||
      ![6, 7, 8].includes(digits) ||
      !algorithm
    )
      throw invalid();
  }
  return {
    secret: secret.replace(/\s/g, '').toUpperCase(),
    step,
    digits,
    algorithm,
  };
}

// 헤더 라벨 정규화 ('서비스명*' → '서비스명')
function normalizeHeader(s: string): string {
  return s.replace(/\*/g, '').trim();
}

// 엑셀 업로드 결과 요약
export interface ImportResult {
  imported: number;
  failed: number;
  errors: { row: number; message: string }[];
}

@Injectable()
export class CredentialService {
  constructor(
    private prisma: PrismaService,
    private crypto: CryptoService,
    private accessLog: AccessLogService,
  ) {}

  // 계정 목록 (최근 수정순) — 검색어/카테고리 필터.
  // page 지정 시 서버 페이징 + no2fa(2FA 미설정 전체 건수, 페이지 무관) 동봉, 없으면 전체 배열.
  async findAll(userId: number, query: QueryCredentialDto = {}) {
    const where: Prisma.CredentialWhereInput = {
      user_id: userId,
      deleted_at: null,
    };
    if (query.category) where.category = query.category;
    if (query.q) {
      where.OR = [
        { name: { contains: query.q } },
        { url: { contains: query.q } },
        { username: { contains: query.q } },
      ];
    }
    const orderBy: Prisma.CredentialOrderByWithRelationInput = {
      updated_at: 'desc',
    };

    const pg = parsePage(query.page, query.limit);
    if (pg) {
      const [rows, total, no2fa] = await this.prisma.$transaction([
        this.prisma.credential.findMany({
          where,
          orderBy,
          skip: pg.skip,
          take: pg.take,
        }),
        this.prisma.credential.count({ where }),
        // no2fa 는 검색/필터와 무관한 전체 기준 (배너용)
        this.prisma.credential.count({
          where: { user_id: userId, deleted_at: null, totp_enc: null },
        }),
      ]);
      return {
        items: rows.map((r) => this.toDto(r)),
        total,
        page: pg.page,
        limit: pg.limit,
        no2fa,
      };
    }

    const rows = await this.prisma.credential.findMany({ where, orderBy });
    return rows.map((r) => this.toDto(r));
  }

  // 단일 계정 조회 (목록 DTO) — 딥링크 진입 시 사용
  async findOne(userId: number, id: number) {
    return this.toDto(await this.findOwned(userId, id));
  }

  // 계정 추가 (비밀번호·TOTP 암호화 저장). 비번 회전 기준일로 password_changed_at 기록
  async create(userId: number, dto: CreateCredentialDto) {
    const created = await this.prisma.credential.create({
      data: {
        user_id: userId,
        name: dto.name.trim(),
        url: dto.url || null,
        category: dto.category,
        username: dto.username.trim(),
        password_enc: this.crypto.encrypt(
          dto.password,
          cipherContext('credential.password_enc', userId),
        ),
        totp_enc: this.crypto.encryptNullable(
          dto.totp,
          cipherContext('credential.totp_enc', userId),
        ),
        password_changed_at: new Date(),
        memo: dto.memo || null,
      },
    });
    return this.toDto(created);
  }

  // 비밀번호·TOTP 원문 복호화 (표시/복사 시 호출). 열람 사실을 감사 로그에 기록
  async reveal(userId: number, id: number, client?: ClientInfo) {
    const row = await this.findOwned(userId, id);
    await this.accessLog.log(
      userId,
      'cred_reveal',
      { type: 'credential', id, name: row.name },
      client,
    );
    return {
      password: this.crypto.decrypt(
        row.password_enc,
        cipherContext('credential.password_enc', row.user_id),
      ),
      totp: row.totp_enc
        ? this.crypto.decrypt(
            row.totp_enc,
            cipherContext('credential.totp_enc', row.user_id),
          )
        : null,
    };
  }

  // 저장된 TOTP 시크릿으로 현재 6자리 코드 생성 (otpauth:// URI 면 secret 파라미터 추출). 감사 로그 기록
  async totpCode(userId: number, id: number, client?: ClientInfo) {
    const row = await this.findOwned(userId, id);
    if (!row.totp_enc) throw new BadRequestException('2FA 시크릿이 없습니다.');
    await this.accessLog.log(
      userId,
      'cred_totp',
      { type: 'credential', id, name: row.name },
      client,
    );
    const { secret, step, digits, algorithm } = parseTotp(
      this.crypto.decrypt(
        row.totp_enc,
        cipherContext('credential.totp_enc', row.user_id),
      ),
    );
    try {
      const otp = authenticator.clone({ step, digits, algorithm });
      return {
        code: otp.generate(secret),
        period: step,
        remaining: otp.timeRemaining(),
      };
    } catch {
      throw new BadRequestException('유효하지 않은 2FA 시크릿입니다.');
    }
  }

  // 계정 수정 (password/totp 가 오면 재암호화. totp 빈 문자열이면 해제). 비번 변경 시 회전 기준일 갱신
  async update(userId: number, id: number, dto: UpdateCredentialDto) {
    await this.findOwned(userId, id);
    const updated = await this.prisma.credential.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        url: dto.url === undefined ? undefined : dto.url || null,
        category: dto.category,
        username: dto.username?.trim(),
        password_enc: dto.password
          ? this.crypto.encrypt(
              dto.password,
              cipherContext('credential.password_enc', userId),
            )
          : undefined,
        password_changed_at: dto.password ? new Date() : undefined,
        totp_enc:
          dto.totp === undefined
            ? undefined
            : this.crypto.encryptNullable(
                dto.totp,
                cipherContext('credential.totp_enc', userId),
              ),
        memo: dto.memo === undefined ? undefined : dto.memo || null,
      },
    });
    return this.toDto(updated);
  }

  // 2FA 백업코드 저장 — 대상 사이트가 준 복구 코드를 붙여 넣은 그대로(줄마다 하나, 앞뒤 공백 · 빈 줄 · 중복 제외) 암호화 저장.
  // 예전에는 앱이 난수를 만들어 저장했는데, 사이트가 모르는 코드라 2FA 기기를 잃었을 때 쓸 수 없었다
  async saveBackupCodes(userId: number, id: number, codes: string[]) {
    await this.findOwned(userId, id);
    const clean = [...new Set(codes.map((c) => c.trim()).filter(Boolean))];
    if (!clean.length)
      throw new BadRequestException('저장할 백업코드가 없습니다.');
    const updated = await this.prisma.credential.update({
      where: { id },
      data: {
        backup_codes_enc: this.crypto.encrypt(
          JSON.stringify(clean),
          cipherContext('credential.backup_codes_enc', userId),
        ),
        backup_codes_by_app: false,
      },
    });
    return this.toDto(updated);
  }

  // 저장된 2FA 백업코드 원문 조회 — 감사 로그 기록. 미설정 시 빈 배열
  async revealBackupCodes(userId: number, id: number, client?: ClientInfo) {
    const row = await this.findOwned(userId, id);
    if (!row.backup_codes_enc) return { codes: [] as string[] };
    await this.accessLog.log(
      userId,
      'cred_backup',
      { type: 'credential', id, name: row.name },
      client,
    );
    return {
      codes: JSON.parse(
        this.crypto.decrypt(
          row.backup_codes_enc,
          cipherContext('credential.backup_codes_enc', row.user_id),
        ),
      ) as string[],
    };
  }

  // 2FA 백업코드 삭제
  async clearBackupCodes(userId: number, id: number) {
    await this.findOwned(userId, id);
    await this.prisma.credential.update({
      where: { id },
      data: { backup_codes_enc: null, backup_codes_by_app: false },
    });
    return { id };
  }

  // 빈 양식 엑셀(.xlsx) 버퍼 — 헤더(필수*)만 포함
  async templateExcel(): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('계정');
    ws.columns = EXPORT_COLUMNS.map((c) => ({
      header: REQUIRED_HEADERS.includes(c.header) ? `${c.header}*` : c.header,
      key: c.key,
      width: c.width,
    }));
    ws.getRow(1).font = { bold: true };
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  // 계정 데이터 엑셀(.xlsx) 내보내기 — 비밀번호/TOTP 는 복호화한 평문으로 출력(사용자 본인 백업). 열람 기록을 남긴다
  async exportExcel(userId: number, client?: ClientInfo): Promise<Buffer> {
    await this.accessLog.log(
      userId,
      'data_export',
      { type: 'account', id: userId, name: 'export:credentials-xlsx' },
      client,
    );
    const rows = await this.prisma.credential.findMany({
      where: { user_id: userId, deleted_at: null },
      orderBy: { id: 'asc' },
    });
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('계정');
    ws.columns = EXPORT_COLUMNS;
    ws.getRow(1).font = { bold: true };
    for (const c of rows) {
      ws.addRow({
        name: c.name,
        url: c.url ?? '',
        category: c.category,
        username: c.username,
        password: this.crypto.decrypt(
          c.password_enc,
          cipherContext('credential.password_enc', c.user_id),
        ),
        totp: c.totp_enc
          ? this.crypto.decrypt(
              c.totp_enc,
              cipherContext('credential.totp_enc', c.user_id),
            )
          : '',
        memo: c.memo ?? '',
      });
    }
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  // 엑셀 양식 업로드 → 행별 검증 후 일괄 추가 (비밀번호/TOTP 암호화 저장)
  async importExcel(userId: number, buffer: Buffer): Promise<ImportResult> {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
    } catch {
      throw new BadRequestException('엑셀 파일을 읽을 수 없습니다.');
    }
    const ws = wb.getWorksheet('계정') ?? wb.worksheets[0];
    if (!ws) throw new BadRequestException('시트를 찾을 수 없습니다.');

    const colOf: Record<string, number> = {};
    ws.getRow(1).eachCell((cell, col) => {
      const key = normalizeHeader(String(cell.text ?? ''));
      if (key) colOf[key] = col;
    });
    const missing = REQUIRED_HEADERS.filter((h) => !colOf[h]);
    if (missing.length)
      throw new BadRequestException(`양식 헤더 누락: ${missing.join(', ')}`);
    if (ws.rowCount > IMPORT_MAX_ROWS + 1)
      throw new BadRequestException(
        `한 번에 ${IMPORT_MAX_ROWS}행까지 가져올 수 있습니다.`,
      );

    // 원문 그대로 — 비밀번호는 앞뒤 공백도 값의 일부라 이것으로 읽는다(내보내기도 그대로 쓴다)
    const rawCell = (row: ExcelJS.Row, h: string) =>
      colOf[h] ? String(row.getCell(colOf[h]).text ?? '') : '';
    const cell = (row: ExcelJS.Row, h: string) => rawCell(row, h).trim();

    const valid: Prisma.CredentialCreateManyInput[] = [];
    const errors: { row: number; message: string }[] = [];

    for (let r = 2; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const name = cell(row, '서비스명');
      const category = cell(row, '카테고리');
      const username = cell(row, '아이디');
      const password = rawCell(row, '비밀번호');
      const hasPassword = password.trim() !== '';
      if (!name && !category && !username && !hasPassword) continue; // 빈 행

      const bad: string[] = [];
      if (!name) bad.push('서비스명');
      if (!category) bad.push('카테고리');
      if (!username) bad.push('아이디');
      if (!hasPassword) bad.push('비밀번호');
      if (bad.length) {
        errors.push({ row: r, message: `${bad.join(', ')} 값 오류` });
        continue;
      }

      const totp = cell(row, '2FA');
      valid.push({
        user_id: userId,
        name,
        url: cell(row, 'URL') || null,
        category,
        username,
        password_enc: this.crypto.encrypt(
          password,
          cipherContext('credential.password_enc', userId),
        ),
        totp_enc: totp
          ? this.crypto.encrypt(
              totp,
              cipherContext('credential.totp_enc', userId),
            )
          : null,
        password_changed_at: new Date(),
        memo: cell(row, '메모') || null,
      });
    }

    const CHUNK = 1000;
    for (let i = 0; i < valid.length; i += CHUNK) {
      await this.prisma.credential.createMany({
        data: valid.slice(i, i + CHUNK),
      });
    }
    return { imported: valid.length, failed: errors.length, errors };
  }

  // 계정 삭제 (soft delete)
  async remove(userId: number, id: number) {
    await this.findOwned(userId, id);
    await this.prisma.credential.update({
      where: { id },
      data: { deleted_at: new Date() },
    });
    return { id };
  }

  // 계정 일괄 삭제 (soft delete)
  async removeMany(userId: number, ids: number[]) {
    if (!ids.length) throw new BadRequestException('삭제할 항목이 없습니다.');
    const { count } = await this.prisma.credential.updateMany({
      where: { id: { in: ids }, user_id: userId, deleted_at: null },
      data: { deleted_at: new Date() },
    });
    return { count };
  }

  // 엔티티 → 목록 DTO. 비밀번호/TOTP 원문은 제외(reveal 로만), 2FA 설정 여부만 노출
  private toDto(c: Credential) {
    return {
      id: c.id,
      name: c.name,
      url: c.url,
      category: c.category,
      username: c.username,
      memo: c.memo,
      has2fa: !!c.totp_enc,
      hasBackupCodes: !!c.backup_codes_enc,
      // 옛 「생성」 기능이 만든 코드 — 화면이 사이트 코드로 바꾸라고 알린다
      backupCodesByApp: !!c.backup_codes_enc && c.backup_codes_by_app,
      passwordChangedAt: c.password_changed_at?.toISOString() ?? null,
      updatedAt: c.updated_at.toISOString(),
    };
  }

  // 본인 소유 + 미삭제 확인
  private async findOwned(userId: number, id: number): Promise<Credential> {
    const row = await this.prisma.credential.findFirst({
      where: { id, user_id: userId, deleted_at: null },
    });
    if (!row) throw new NotFoundException('계정을 찾을 수 없습니다.');
    return row;
  }
}
