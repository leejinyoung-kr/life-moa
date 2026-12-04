import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard } from '@nestjs/passport';
import { ApiExcludeController } from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import {
  CurrentUser,
  GoogleAuthGuard,
  Public,
} from '@leejinyoung-kr/core-auth';
import { env } from '../config/env';
import type { AuthUser } from './auth-user';
import { AuthService, GoogleUser } from './auth.service';
import { RequestEmailCodeDto, VerifyEmailCodeDto } from './dto/email-login.dto';
import { VaultGuard } from '../security/vault.guard';
import { FileService } from '../file/file.service';

// 이름에 앱 접두사 — 같은 호스트의 다른 포트 앱과 쿠키가 섞이지 않게 (쿠키는 포트를 구분하지 않는다)
export const REFRESH_COOKIE = 'll_refresh_token';
export const HAS_SESSION_COOKIE = 'll_has_session';

// 요청에서 클라이언트 IP 추출 (신규 기기 감지/세션 기록용) — trust proxy(TRUST_PROXY)가 정한 req.ip 를 쓴다.
// X-Forwarded-For 첫 값을 직접 읽으면 프록시 없이 들어온 요청이 헤더로 IP 를 꾸밀 수 있다 (core-logging @Client() 와 같은 기준)
export function clientIp(req: Request): string | undefined {
  return req.ip?.trim();
}

// 갱신 토큰 쿠키 옵션 — 항상 SameSite=Lax(운영은 +Secure). 프론트와 API 가 같은 호스트(운영은 같은 origin, 로컬은 다른 포트)라 같은 사이트로 취급되어
// Lax 로도 fetch(credentials:'include') 에 실리고, 외부 사이트에서 /auth/refresh·/logout 을 부르는 CSRF 는 막힌다.
// maxAge는 사용자 설정(session_expiry) 기준 refresh 토큰 수명(ms)을 그대로 사용 — 토큰보다 쿠키가 더 오래 남지 않도록
export function refreshCookieOptions(maxAge: number): CookieOptions {
  const isProd = env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge,
  };
}

// refresh 쿠키 존재 여부를 프론트가 JS로 미리 확인할 수 있게 하는 힌트 쿠키(값 자체는 비민감).
// httpOnly가 아니어서 refresh 쿠키와 옵션이 다름 — 쿠키 자체 유무 외엔 노출 정보 없음. refresh 쿠키와 동일한 maxAge 유지
export function hasSessionCookieOptions(maxAge: number): CookieOptions {
  const isProd = env.NODE_ENV === 'production';
  return {
    httpOnly: false,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge,
  };
}

@ApiExcludeController()
@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private files: FileService,
  ) {}

  // 현재 로그인 사용자 (토큰 필요) — 사이드바/설정 표시용
  // JwtStrategy(core-auth)는 토큰의 모든 클레임을 req.user에 그대로 싣기 때문에,
  // 프론트로 나가는 응답 계약을 지키기 위해 필요한 필드만 골라 반환한다.
  @Get('me')
  me(@CurrentUser() user: AuthUser): AuthUser {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      picture: user.picture,
    };
  }

  // 계정 영구 삭제 (토큰 필요) — 전 도메인 데이터 + 사용자 제거 + B2 원본 정리. 되돌릴 수 없어 마스터 잠금(VaultGuard) 통과도 요구.
  // 파일 행은 사용자 삭제로 함께 지워져 키를 잃으므로 키를 먼저 모은다
  @Delete('me')
  @UseGuards(VaultGuard)
  async deleteAccount(@CurrentUser() user: AuthUser) {
    const keys = await this.files.objectKeysOf(user.id);
    const res = await this.authService.deleteAccount(user.id);
    await this.files.purgeObjects(user.id, keys);
    return res;
  }

  @Public()
  @Get('google')
  @UseGuards(AuthGuard('google'))
  googleAuth() {}

  @Public()
  @Get('google/callback')
  @UseGuards(GoogleAuthGuard)
  async googleCallback(
    @Req() req: Request & { user?: GoogleUser },
    @Res() res: Response,
  ) {
    const frontendUrl = env.FRONTEND_URL;

    // 화이트리스트 외 계정 등 인증 실패 — 프론트 로그인으로 에러 리다이렉트
    if (!req.user) {
      return res.redirect(`${frontendUrl}/login?error=not_allowed`);
    }

    // 기기/IP 추출 — 신규 기기 로그인 감지용
    const { refresh, refreshTtlMs } = await this.authService.login(req.user, {
      ip: clientIp(req),
      userAgent: req.headers['user-agent'],
    });
    // refresh 는 httpOnly 쿠키로만. access 는 URL 에 싣지 않는다(프론트 앞단 로그 · 브라우저 기록에 남는다) —
    // 콜백 화면이 이 쿠키로 /auth/refresh 를 불러 받는다
    res.cookie(REFRESH_COOKIE, refresh, refreshCookieOptions(refreshTtlMs));
    res.cookie(HAS_SESSION_COOKIE, '1', hasSessionCookieOptions(refreshTtlMs));
    res.redirect(`${frontendUrl}/auth/callback`);
  }

  // 로컬 개발용 원클릭 로그인 — 고정 유저로 즉시 세션 발급. production에서는 완전히 비활성화(fail-closed)
  @Public()
  @Get('dev-login')
  async devLogin(@Req() req: Request, @Res() res: Response) {
    if (env.NODE_ENV === 'production') {
      return res.status(404).send('Not Found');
    }
    const frontendUrl = env.FRONTEND_URL;
    const { refresh, refreshTtlMs } = await this.authService.devLogin({
      ip: clientIp(req),
      userAgent: req.headers['user-agent'],
    });
    res.cookie(REFRESH_COOKIE, refresh, refreshCookieOptions(refreshTtlMs));
    res.cookie(HAS_SESSION_COOKIE, '1', hasSessionCookieOptions(refreshTtlMs));
    res.redirect(`${frontendUrl}/auth/callback`);
  }

  // 이메일 코드 발송 — 구글 로그인 불가 환경용 대체 인증. 분당 5회 제한(스팸/열거 차단)
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('email/request')
  async requestEmailCode(@Body() dto: RequestEmailCodeDto) {
    return this.authService.requestEmailCode(dto.email);
  }

  // 이메일 코드 검증 → 성공 시 refresh 쿠키 설정 + access 반환. 분당 10회 제한
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('email/verify')
  async verifyEmailCode(
    @Body() dto: VerifyEmailCodeDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { access, refresh, refreshTtlMs } =
      await this.authService.verifyEmailCode(dto.email, dto.code, {
        ip: clientIp(req),
        userAgent: req.headers['user-agent'],
      });
    res.cookie(REFRESH_COOKIE, refresh, refreshCookieOptions(refreshTtlMs));
    res.cookie(HAS_SESSION_COOKIE, '1', hasSessionCookieOptions(refreshTtlMs));
    return { token: access };
  }

  // 갱신 토큰(쿠키)으로 새 access 발급 — access 만료 시 프론트가 호출. 접속 정보는 옛 토큰 재사용 기록용
  // 무제한 리프레시 시도 방지 — 분당 30회 제한
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post('refresh')
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = (req.cookies?.[REFRESH_COOKIE] as string | undefined) ?? '';
    const { access, refresh, refreshTtlMs } = await this.authService.refresh(
      token,
      {
        ip: clientIp(req),
        userAgent: req.headers['user-agent'],
      },
    );
    res.cookie(REFRESH_COOKIE, refresh, refreshCookieOptions(refreshTtlMs));
    res.cookie(HAS_SESSION_COOKIE, '1', hasSessionCookieOptions(refreshTtlMs));
    return { token: access };
  }

  // 로그아웃 — refresh 토큰 화이트리스트 폐기 + 쿠키 제거 (access 는 클라이언트가 폐기)
  @Public()
  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = (req.cookies?.[REFRESH_COOKIE] as string | undefined) ?? '';
    await this.authService.logout(token);
    res.clearCookie(REFRESH_COOKIE, {
      ...refreshCookieOptions(0),
      maxAge: undefined,
    });
    res.clearCookie(HAS_SESSION_COOKIE, {
      ...hasSessionCookieOptions(0),
      maxAge: undefined,
    });
    return { ok: true };
  }
}
