import {
  Injectable,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createReadStream } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { SaveFileInput, StorageService, StoredFile } from './storage.service';

/** Files on the local disk, under UPLOAD_DIR. */
@Injectable()
export class LocalDiskStorage extends StorageService {
  private readonly logger = new Logger(LocalDiskStorage.name);
  private readonly root: string;

  constructor(config: ConfigService) {
    super();
    this.root = resolve(config.getOrThrow<string>('UPLOAD_DIR'));
  }

  async save(input: SaveFileInput): Promise<StoredFile> {
    const key = `${input.workspaceId}/${randomUUID()}${extname(input.filename).toLowerCase()}`;
    const target = this.pathOf(key);

    try {
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, input.buffer);
    } catch (error) {
      throw this.writeFailed(target, error);
    }

    return { key, size: input.buffer.length };
  }

  read(key: string): Promise<Readable> {
    return Promise.resolve(createReadStream(this.pathOf(key)));
  }

  async remove(key: string): Promise<void> {
    try {
      await unlink(this.pathOf(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }

  /**
   * Disco cheio, somente-leitura ou sem permissão viram 503 com motivo: o erro
   * cru do sistema chegava ao usuário como 500 genérico, sem pista nenhuma.
   */
  private writeFailed(target: string, error: unknown): ServiceUnavailableException {
    this.logger.error(
      `falha ao gravar ${target}`,
      error instanceof Error ? error.stack : String(error),
    );

    return new ServiceUnavailableException({
      code: 'STORAGE_WRITE_FAILED',
      message: 'Não foi possível gravar o arquivo no servidor.',
    });
  }

  /** Absolute path of the key, rejecting anything that escapes the root. */
  private pathOf(key: string): string {
    const target = resolve(join(this.root, key));
    const inside = relative(this.root, target);

    if (inside.startsWith('..') || inside.startsWith(sep) || inside.length === 0) {
      throw new InternalServerErrorException({
        code: 'INVALID_STORAGE_KEY',
        message: 'Chave de arquivo inválida.',
      });
    }

    return target;
  }
}
