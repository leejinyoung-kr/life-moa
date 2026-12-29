import { Injectable, NotFoundException } from '@nestjs/common';
import { LoginSession, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AccessLogService } from '../access-log/access-log.service';
import type { ClientInfo } from '@leejinyoung-kr/core-logging';
import { assertNotDemo } from '../common/demo';

// 「이 기기」 는 요청한 access 토큰의 세션 id(sid)로 가린다. login_session.is_current 는 마지막으로 로그인한 기기라
// 다른 기기가 로그인하면 넘어간다 — sid 가 없는 옛 토큰(배포 직후 15분)에서만 대신 쓴다
@Injectable()
export class SecurityService {
  constructor(
    private prisma: PrismaService,
    private accessLog: AccessLogService,
  ) {}

  // 활성 로그인 세션 목록 (요청 기기 먼저, 최근활동순)
  async sessions(userId: number, sid?: number) {
    const rows = await this.prisma.loginSession.findMany({
      where: { user_id: userId, revoked_at: null },
      orderBy: { last_active_at: 'desc' },
    });
    return rows
      .map((s) => this.sessionDto(s, this.isRequester(s, sid)))
      .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));
  }

  // 단일 세션 로그아웃/차단 (요청 기기는 불가, 데모는 불가) — 연결된 refresh 토큰 폐기 + 그 기기의 푸시 구독 삭제
  async revokeSession(
    userId: number,
    id: number,
    sid?: number,
    client?: ClientInfo,
  ) {
    assertNotDemo('다른 기기를 로그아웃');
    const session = await this.prisma.loginSession.findFirst({
      where: { id, user_id: userId, revoked_at: null },
    });
    if (!session) throw new NotFoundException('세션을 찾을 수 없습니다.');
    if (this.isRequester(session, sid))
      throw new NotFoundException('현재 기기는 로그아웃할 수 없습니다.');
    await this.prisma.$transaction([
      this.prisma.loginSession.update({
        where: { id },
        data: { revoked_at: new Date() },
      }),
      this.prisma.refreshToken.updateMany({
        where: { session_id: id, revoked_at: null },
        data: { revoked_at: new Date() },
      }),
      this.prisma.pushSubscription.deleteMany({ where: { session_id: id } }),
    ]);
    await this.accessLog.log(
      userId,
      'session_revoke',
      { type: 'security', id, name: session.device },
      client,
    );
    return { id };
  }

  // 요청 기기 제외 전체 로그아웃 (데모는 불가) — 연결된 refresh 토큰 폐기 + 그 기기들의 푸시 구독 삭제
  async revokeAll(userId: number, sid?: number, client?: ClientInfo) {
    assertNotDemo('다른 기기를 로그아웃');
    const exceptRequester: Prisma.LoginSessionWhereInput = sid
      ? { id: { not: sid } }
      : { is_current: false };
    const sessions = await this.prisma.loginSession.findMany({
      where: { user_id: userId, revoked_at: null, ...exceptRequester },
      select: { id: true },
    });
    const ids = sessions.map((s) => s.id);
    await this.prisma.$transaction([
      this.prisma.loginSession.updateMany({
        where: { id: { in: ids } },
        data: { revoked_at: new Date() },
      }),
      this.prisma.refreshToken.updateMany({
        where: { session_id: { in: ids }, revoked_at: null },
        data: { revoked_at: new Date() },
      }),
      this.prisma.pushSubscription.deleteMany({
        where: { session_id: { in: ids } },
      }),
    ]);
    await this.accessLog.log(
      userId,
      'session_revoke',
      { type: 'security', id: userId, name: `all:${ids.length}` },
      client,
    );
    return { revoked: ids.length };
  }

  private sessionDto(s: LoginSession, isCurrent: boolean) {
    return {
      id: s.id,
      device: s.device,
      deviceType: s.device_type,
      location: s.location,
      isCurrent,
      status: s.status,
      lastActiveAt: s.last_active_at.toISOString(),
    };
  }

  // 요청 기기인지 — sid 가 있으면 sid, 없으면 is_current
  private isRequester(s: LoginSession, sid: number | undefined): boolean {
    return sid ? s.id === sid : s.is_current;
  }
}
