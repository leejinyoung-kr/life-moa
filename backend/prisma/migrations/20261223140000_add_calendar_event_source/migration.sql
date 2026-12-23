-- 외부 일정 받아 오기 (ADR 0012) — 받아 온 일정은 받아 온 곳 · 그쪽 id 로 찾아 고치고, 목록에서 빠지면 지운다
-- AlterTable
ALTER TABLE `calendar_event`
    ADD COLUMN `source` VARCHAR(30) NULL COMMENT '받아 온 곳 (NULL 은 직접 넣음)' AFTER `notify`,
    ADD COLUMN `external_id` VARCHAR(100) NULL COMMENT '받아 온 곳의 일정 id' AFTER `source`;

-- CreateIndex — 직접 넣은 일정은 둘 다 NULL 이라 겹쳐도 된다(MariaDB 유니크는 NULL 을 같은 값으로 보지 않는다)
CREATE UNIQUE INDEX `calendar_event_user_id_source_external_id_key` ON `calendar_event`(`user_id`, `source`, `external_id`);
