import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isServerless } from '../../common/runtime';
import { LocalDiskStorage } from './local-disk.storage';
import { S3Storage } from './s3.storage';
import { StorageService } from './storage.service';
import { UnavailableStorage } from './unavailable.storage';

/**
 * Com S3_BUCKET os anexos vão para o bucket (produção, inclusive serverless);
 * sem ele ficam no disco local, que é o caminho do desenvolvimento e dos testes.
 * Em host serverless o disco não serve (somente-leitura e efêmero), então sem
 * bucket o driver recusa o upload com motivo em vez de estourar 500 genérico.
 */
export function createStorageService(config: ConfigService): StorageService {
  if (config.get<string>('S3_BUCKET')) {
    return new S3Storage(config);
  }

  if (isServerless()) {
    new Logger('StorageModule').error(
      'S3_BUCKET vazio em host serverless: anexos desligados. Configure o bucket (S3_BUCKET, S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY) nas variáveis da API.',
    );

    return new UnavailableStorage();
  }

  return new LocalDiskStorage(config);
}

@Module({
  providers: [
    {
      provide: StorageService,
      inject: [ConfigService],
      useFactory: createStorageService,
    },
  ],
  exports: [StorageService],
})
export class StorageModule {}
