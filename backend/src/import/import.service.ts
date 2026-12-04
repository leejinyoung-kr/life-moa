import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CryptoService, readCipherHeader } from '@leejinyoung-kr/core-security';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from '../auth/auth-user';
import {
  cipherContext,
  exportContext,
  type CipherField,
} from '../crypto/crypto-fields';

// 복원 결과 요약
export interface RestoreResult {
  imported: number;
  skipped: number;
  errors: string[];
}

// 백업 JSON 의 계정 1건에서 읽는 칸 (export.credentialsJson 과 대응) — 업로드 내용이라 타입은 행마다 확인한다
const TEXT_FIELDS = [
  'name',
  'url',
  'category',
  'username',
  'password_enc',
  'totp_enc',
  'backup_codes_enc',
  'memo',
] as const;
type BackupCredential = Partial<
  Record<(typeof TEXT_FIELDS)[number], string | null>
> & { backup_codes_by_app?: boolean };

// credential 열 한도(schema.prisma) — 넘는 행은 저장 전에 막아 뒤쪽에서 실패하지 않게 한다
const MAX_LEN = { name: 100, url: 300, category: 50, username: 200, memo: 300 };

@Injectable()
export class ImportService {
  constructor(
    private prisma: PrismaService,
    private crypto: CryptoService,
  ) {}

  // 백업 암호문을 푼다 — 계정 JSON 백업(이메일 문맥) → ZIP 의 원본 행(같은 사용자 id 문맥) 순으로 시도.
  // v1(이전 포맷)은 문맥 없이 읽힌다(CREDENTIAL_SECRET 이 있을 때만). 풀리지 않으면 null
  private unwrap(
    enc: string,
    field: CipherField,
    user: AuthUser,
  ): string | null {
    for (const context of [
      exportContext(field, user.email),
      cipherContext(field, user.id),
    ]) {
      try {
        return this.crypto.decrypt(enc, context);
      } catch {
        // 다음 문맥으로
      }
    }
    return null;
  }

  // 계정 보관함 JSON 백업 복원 — 암호문을 풀어 이 사용자의 저장 문맥으로 다시 암호화해 넣는다.
  // 풀리지 않는 행(다른 계정의 백업, 이 서버에 없는 키, 손상)은 넣지 않고 오류로 돌려준다 —
  // 복호화 안 되는 행이 들어가면 보안 점수처럼 전체를 복호화하는 화면이 통째로 실패한다
  async restoreCredentials(
    user: AuthUser,
    buffer: Buffer,
  ): Promise<RestoreResult> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(buffer.toString('utf8'));
    } catch {
      throw new BadRequestException('JSON 파일을 읽을 수 없습니다.');
    }

    // { credentials: [...] } 또는 배열 자체 허용
    const list: unknown = Array.isArray(parsed)
      ? parsed
      : (parsed as { credentials?: unknown } | null)?.credentials;
    if (!Array.isArray(list) || list.length === 0) {
      throw new BadRequestException(
        '복원할 계정 데이터가 없습니다. (credentials 배열 필요)',
      );
    }

    // 기존 계정 (name|username) 집합 — 반복 업로드 시 중복 삽입 방지(멱등성). 지운 계정은 백업에서 되살릴 수 있게 뺀다
    const existing = await this.prisma.credential.findMany({
      where: { user_id: user.id, deleted_at: null },
      select: { name: true, username: true },
    });
    const seen = new Set(existing.map((e) => `${e.name} ${e.username}`));

    const valid: Prisma.CredentialCreateManyInput[] = [];
    const errors: string[] = [];
    let skipped = 0;

    list.forEach((raw: unknown, i) => {
      const c = this.readRow(raw);
      if (!c) {
        errors.push(`${i + 1}행: 형식 오류 (객체 · 글자 값이 아님)`);
        skipped++;
        return;
      }
      const name = c.name?.trim();
      const username = c.username?.trim();
      const enc = c.password_enc;
      if (!name || !username || !enc) {
        skipped++;
        return;
      }
      const row = `${i + 1}행 '${name.slice(0, 50)}'`;
      const url = c.url || null;
      const category = c.category || '기타';
      const memo = c.memo || null;
      const tooLong = Object.entries({ name, url, category, username, memo })
        .filter(([k, v]) => v && v.length > MAX_LEN[k as keyof typeof MAX_LEN])
        .map(([k]) => k);
      if (tooLong.length) {
        errors.push(`${row}: 너무 긴 값 (${tooLong.join(', ')})`);
        skipped++;
        return;
      }
      // 암호문 형식 검증 — 평문/손상 데이터 차단. 2FA · 백업코드가 깨졌을 때 조용히 빼면 그것 없이 복원되므로 행 전체를 오류로 본다
      if (
        !readCipherHeader(enc) ||
        (c.totp_enc && !readCipherHeader(c.totp_enc)) ||
        (c.backup_codes_enc && !readCipherHeader(c.backup_codes_enc))
      ) {
        errors.push(`${row}: 암호문 형식 오류 (동일 백업 파일인지 확인)`);
        skipped++;
        return;
      }
      // 이미 존재하거나 같은 파일 내 중복인 (name|username) 은 건너뜀
      const dedupKey = `${name} ${username}`;
      if (seen.has(dedupKey)) {
        skipped++;
        return;
      }
      const password = this.unwrap(enc, 'credential.password_enc', user);
      const totp = c.totp_enc
        ? this.unwrap(c.totp_enc, 'credential.totp_enc', user)
        : null;
      const codes = c.backup_codes_enc
        ? this.unwrap(c.backup_codes_enc, 'credential.backup_codes_enc', user)
        : null;
      if (
        password === null ||
        (c.totp_enc && totp === null) ||
        (c.backup_codes_enc && codes === null)
      ) {
        errors.push(
          `${row}: 복호화 실패 — 다른 계정의 백업이거나 백업에 쓰인 키가 이 서버에 없음`,
        );
        skipped++;
        return;
      }
      seen.add(dedupKey);
      const seal = (plain: string | null, field: CipherField) =>
        plain === null
          ? null
          : this.crypto.encrypt(plain, cipherContext(field, user.id));
      valid.push({
        user_id: user.id,
        name,
        url,
        category,
        username,
        password_enc: this.crypto.encrypt(
          password,
          cipherContext('credential.password_enc', user.id),
        ),
        totp_enc: seal(totp, 'credential.totp_enc'),
        backup_codes_enc: seal(codes, 'credential.backup_codes_enc'),
        // 표시가 없는 백업(2026-12 전)의 백업코드는 모두 옛 「생성」 기능이 만든 것이다
        backup_codes_by_app:
          codes === null ? false : (c.backup_codes_by_app ?? true),
        password_changed_at: new Date(),
        memo,
      });
    });

    // 묶음마다 따로 저장하면 뒤 묶음이 실패할 때 앞 묶음만 남는다 — 한 트랜잭션으로 넣는다
    const CHUNK = 500;
    if (valid.length) {
      await this.prisma.$transaction(async (tx) => {
        for (let i = 0; i < valid.length; i += CHUNK) {
          await tx.credential.createMany({ data: valid.slice(i, i + CHUNK) });
        }
      });
    }
    return { imported: valid.length, skipped, errors };
  }

  // 업로드한 행 하나를 읽는다 — 객체가 아니거나 칸 값이 글자 · null 이 아니면 null
  private readRow(raw: unknown): BackupCredential | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    const row: BackupCredential = {};
    for (const k of TEXT_FIELDS) {
      const v = obj[k];
      if (v === undefined || v === null) continue;
      if (typeof v !== 'string') return null;
      row[k] = v;
    }
    if (typeof obj.backup_codes_by_app === 'boolean')
      row.backup_codes_by_app = obj.backup_codes_by_app;
    return row;
  }
}
