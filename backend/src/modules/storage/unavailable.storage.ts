import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { Readable } from 'node:stream';
import { StorageService, StoredFile } from './storage.service';

/**
 * Driver de recusa: em host serverless sem `S3_BUCKET` não existe lugar durável
 * para o arquivo (o disco é somente-leitura e o processo morre no cold start).
 * Antes disso o upload estourava um erro de sistema e chegava ao usuário como
 * 500 genérico; aqui a resposta diz o que está faltando.
 */
@Injectable()
export class UnavailableStorage extends StorageService {
  save(): Promise<StoredFile> {
    return Promise.reject(this.notConfigured());
  }

  read(): Promise<Readable> {
    return Promise.reject(this.notConfigured());
  }

  remove(): Promise<void> {
    return Promise.reject(this.notConfigured());
  }

  private notConfigured(): ServiceUnavailableException {
    return new ServiceUnavailableException({
      code: 'STORAGE_NOT_CONFIGURED',
      message:
        'Armazenamento de arquivos não configurado nesta instalação. Peça ao administrador para definir o bucket (S3_BUCKET) na API.',
    });
  }
}
