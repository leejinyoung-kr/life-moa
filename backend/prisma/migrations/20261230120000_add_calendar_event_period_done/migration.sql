-- 기간 일정 · 완료 표시 — 기간은 시작일만 더하고 date 는 마감일로 둔다(알림 · D-day 가 그대로), 완료는 받아 온 일정이 완료돼도 지우지 않고 남기려고
-- AlterTable
ALTER TABLE `calendar_event`
    ADD COLUMN `period_start` DATE NULL COMMENT '기간 시작일(NULL 은 하루 일정)' AFTER `notify`,
    ADD COLUMN `done` BOOLEAN NOT NULL DEFAULT false COMMENT '완료 여부' AFTER `period_start`;
