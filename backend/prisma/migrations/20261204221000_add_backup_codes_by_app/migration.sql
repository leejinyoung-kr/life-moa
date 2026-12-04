-- AlterTable
ALTER TABLE `credential` ADD COLUMN `backup_codes_by_app` BOOLEAN NOT NULL DEFAULT false COMMENT '백업코드를 앱이 만들었는지' AFTER `backup_codes_enc`;

-- 지금까지 저장된 백업코드는 모두 옛 「생성」 기능이 만든 난수다 (붙여 넣는 기능이 없었고, 백업 복원도 그 값을 되살린 것)
UPDATE `credential` SET `backup_codes_by_app` = true WHERE `backup_codes_enc` IS NOT NULL;
