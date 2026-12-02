import { Controller, ForbiddenException, Headers, Post, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { timingSafeEqual } from 'node:crypto';
import { Public } from '../../common/decorators/public.decorator';
import { JobsService, TickResult } from './jobs.service';

/**
 * Tique das tarefas de fundo, chamado por um relógio externo (cron-job.org) a
 * cada 15 minutos. Não é rota de usuário: sai do Swagger e não passa pelo JWT,
 * o segredo em `JOBS_SECRET` é a única credencial.
 */
@ApiExcludeController()
@Public()
@SkipThrottle()
@Controller('jobs')
export class JobsController {
  constructor(
    private readonly jobs: JobsService,
    private readonly config: ConfigService,
  ) {}

  @Post('tick')
  async tick(
    @Headers('x-jobs-secret') header?: string,
    @Headers('authorization') authorization?: string,
  ): Promise<TickResult> {
    this.authorize(header ?? bearerOf(authorization));

    return this.jobs.tick();
  }

  /**
   * Sem segredo configurado a rota não existe: responder 403 já contaria que
   * ela está aí.
   */
  private authorize(given: string | undefined): void {
    const expected = this.config.get<string>('JOBS_SECRET') ?? '';

    if (expected === '') {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Recurso não encontrado.' });
    }

    if (!given || !matches(given, expected)) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Segredo inválido.' });
    }
  }
}

function bearerOf(authorization?: string): string | undefined {
  if (!authorization || !authorization.toLowerCase().startsWith('bearer ')) {
    return undefined;
  }

  return authorization.slice(7).trim();
}

/** Comparação de tempo constante: o tamanho diferente já sai antes. */
function matches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);

  return a.length === b.length && timingSafeEqual(a, b);
}
