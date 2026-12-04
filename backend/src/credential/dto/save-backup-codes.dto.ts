import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsString,
  MaxLength,
} from 'class-validator';

// 2FA 백업코드 저장 — 대상 사이트가 준 복구 코드 목록 (보통 8 ~ 16개)
export class SaveBackupCodesDto {
  @ApiProperty({ type: [String], example: ['1234 5678', '2345 6789'] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  codes!: string[];
}
