import { ConfigService } from '@nestjs/config';
import { LocalDiskStorage } from './local-disk.storage';
import { S3Storage } from './s3.storage';
import { createStorageService } from './storage.module';
import { UnavailableStorage } from './unavailable.storage';

function configOf(values: Record<string, unknown>): ConfigService {
  return {
    get: (key: string) => values[key],
    getOrThrow: (key: string) => {
      const value = values[key];

      if (value === undefined) {
        throw new Error(`missing ${key}`);
      }

      return value;
    },
  } as unknown as ConfigService;
}

describe('createStorageService', () => {
  const vercel = process.env.VERCEL;

  afterEach(() => {
    if (vercel === undefined) {
      delete process.env.VERCEL;
    } else {
      process.env.VERCEL = vercel;
    }
  });

  it('uses the bucket when S3_BUCKET is set', () => {
    const service = createStorageService(
      configOf({
        S3_BUCKET: 'anexos',
        S3_ACCESS_KEY_ID: 'key',
        S3_SECRET_ACCESS_KEY: 'secret',
      }),
    );

    expect(service).toBeInstanceOf(S3Storage);
  });

  it('falls back to the local disk outside serverless', () => {
    delete process.env.VERCEL;

    const service = createStorageService(configOf({ UPLOAD_DIR: './storage/uploads' }));

    expect(service).toBeInstanceOf(LocalDiskStorage);
  });

  it('refuses uploads on serverless without a bucket', async () => {
    process.env.VERCEL = '1';

    const service = createStorageService(configOf({ UPLOAD_DIR: './storage/uploads' }));

    expect(service).toBeInstanceOf(UnavailableStorage);

    await expect(
      service.save({
        workspaceId: 'w',
        filename: 'a.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('a'),
      }),
    ).rejects.toMatchObject({ response: { code: 'STORAGE_NOT_CONFIGURED' } });
    await expect(service.read('w/a.txt')).rejects.toMatchObject({
      response: { code: 'STORAGE_NOT_CONFIGURED' },
    });
    await expect(service.remove('w/a.txt')).rejects.toMatchObject({
      response: { code: 'STORAGE_NOT_CONFIGURED' },
    });
  });
});
