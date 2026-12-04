import { Module } from '@nestjs/common';
import { StorageModule } from '@leejinyoung-kr/core-storage';
import { env } from '../config/env';
import { NotificationModule } from '../notification/notification.module';
import { FileController } from './file.controller';
import { FileService } from './file.service';
import { SystemLogModule } from '../system-log/system-log.module';

@Module({
  imports: [
    NotificationModule,
    SystemLogModule,
    StorageModule.forRoot({
      bucket: env.B2_BUCKET_NAME,
      endpoint: env.B2_ENDPOINT,
      region: env.B2_BUCKET_REGION,
      accessKeyId: env.B2_KEY_ID,
      secretAccessKey: env.B2_APPLICATION_KEY,
    }),
  ],
  controllers: [FileController],
  providers: [FileService],
  // 계정 삭제(AuthController)가 B2 원본 정리에 쓴다
  exports: [FileService],
})
export class FileModule {}
