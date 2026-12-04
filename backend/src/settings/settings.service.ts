import { Injectable } from '@nestjs/common';
import { Prisma, UserSettings } from '@prisma/client';
import type { AuthUser } from '../auth/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateSettingsDto } from './dto/update-settings.dto';
import { DEFAULT_CATEGORIES } from './settings.defaults';

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService) {}

  // 설정 행 조회, 없으면 기본값으로 생성 (1:1 보장). 처음 여는 요청이 겹쳐 유니크 충돌(P2002)이 나면 먼저 만든 행을 읽는다
  private async getOrCreate(userId: number): Promise<UserSettings> {
    const existing = await this.prisma.userSettings.findUnique({
      where: { user_id: userId },
    });
    if (existing) return existing;
    try {
      return await this.prisma.userSettings.create({
        data: {
          user_id: userId,
          categories: DEFAULT_CATEGORIES,
        },
      });
    } catch (e) {
      if (
        !(e instanceof Prisma.PrismaClientKnownRequestError) ||
        e.code !== 'P2002'
      )
        throw e;
      return this.prisma.userSettings.findUniqueOrThrow({
        where: { user_id: userId },
      });
    }
  }

  // 구글 계정과 연결됐는지 — 이메일 인증코드로만 만든 계정은 google_id 가 없다
  private async isGoogleLinked(userId: number): Promise<boolean> {
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { google_id: true },
    });
    return !!row?.google_id;
  }

  // 엔티티 → 응답 DTO. user(토큰)에서 계정 정보, 설정행에서 선호값.
  private toDto(s: UserSettings, user: AuthUser, google: boolean) {
    return {
      user: {
        email: user.email,
        name: user.name,
        picture: user.picture,
        google,
      },
      displayName: s.display_name ?? user.name,
      notifUpload: s.notif_upload,
      notifMaturity: s.notif_maturity,
      notifDeadline: s.notif_deadline,
      notifPwRotation: s.notif_pw_rotation,
      showHolidays: s.show_holidays,
      sessionExpiry: s.session_expiry,
      pwAutoHide: s.pw_auto_hide,
      categories: s.categories,
    };
  }

  // 설정 조회 (없으면 기본값 생성 후 반환)
  async get(user: AuthUser) {
    const row = await this.getOrCreate(user.id);
    return this.toDto(row, user, await this.isGoogleLinked(user.id));
  }

  // 설정 부분 수정 — 전달된 필드만 반영
  async update(user: AuthUser, dto: UpdateSettingsDto) {
    await this.getOrCreate(user.id);

    const data: Prisma.UserSettingsUpdateInput = {
      display_name: dto.displayName,
      notif_upload: dto.notifUpload,
      notif_maturity: dto.notifMaturity,
      notif_deadline: dto.notifDeadline,
      notif_pw_rotation: dto.notifPwRotation,
      show_holidays: dto.showHolidays,
      session_expiry: dto.sessionExpiry,
      pw_auto_hide: dto.pwAutoHide,
      categories: dto.categories,
    };
    const updated = await this.prisma.userSettings.update({
      where: { user_id: user.id },
      data,
    });
    return this.toDto(updated, user, await this.isGoogleLinked(user.id));
  }
}
