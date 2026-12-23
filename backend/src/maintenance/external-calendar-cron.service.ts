import { Injectable } from '@nestjs/common';
import { Job } from '@leejinyoung-kr/core-jobs';
import { ExternalCalendarService } from '../calendar/external-calendar.service';

// 10분마다(매시 5분부터) — 외부 일정 목록을 받아 캘린더에 맞춘다 (ADR 0012).
// 정각을 피해 03:00 휴지통 정리 · 09:00 알림 작업과 겹치지 않고, 알림 전 08:55 에 한 번 돈다
@Injectable()
export class ExternalCalendarCronService {
  constructor(private external: ExternalCalendarService) {}

  @Job({
    name: 'external-calendar',
    cron: '5-59/10 * * * *',
    leaseMs: 5 * 60_000,
  })
  async sync(): Promise<string> {
    if (!this.external.enabled)
      return '외부 일정 주소 · 토큰 · 사용자 없음 — 건너뜀';
    const r = await this.external.sync();
    return `외부 일정 ${r.received}건 받음 — 새로 ${r.created} · 고침 ${r.updated} · 지움 ${r.removed}`;
  }
}
