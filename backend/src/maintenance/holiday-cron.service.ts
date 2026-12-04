import { Injectable } from '@nestjs/common';
import { Job } from '@leejinyoung-kr/core-jobs';
import { HolidayService } from '../holiday/holiday.service';

// 매월 1일 새벽 2시 — 올해/내년 공휴일을 API 에서 새로 받아 캐시를 바꾼다. 사용자가 캘린더를 열 때 외부 API 호출 없이 바로 보이고,
// 이미 캐시된 연도도 매달 새로 받아 임시공휴일 지정 · 정정이 반영된다.
// 실패(API 오류)는 던져서 실행 기록(job_run)과 시스템 로그("예약 작업 실패")에 core-jobs 가 남긴다. 키가 없으면 건너뛴다
@Injectable()
export class HolidayCronService {
  constructor(private holidayService: HolidayService) {}

  @Job({ name: 'holiday-prefetch', cron: '0 2 1 * *', leaseMs: 5 * 60_000 })
  async prefetch(): Promise<string> {
    if (!this.holidayService.enabled) return '공휴일 API 키 없음 — 건너뜀';
    const year = new Date().getFullYear();
    const thisYear = await this.holidayService.refreshYear(year);
    const nextYear = await this.holidayService.refreshYear(year + 1);
    return `공휴일 캐시 갱신: ${year}년 ${thisYear}건, ${year + 1}년 ${nextYear}건`;
  }
}
