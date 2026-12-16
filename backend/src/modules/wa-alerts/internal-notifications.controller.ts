import { Controller, ForbiddenException, Headers, NotFoundException, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { timingSafeEqual } from 'node:crypto';
import { Public } from '../../common/decorators/public.decorator';
import { WaDigestResult, WaDigestService } from './wa-digest.service';

/**
 * Resumo diário de prazos por WhatsApp, chamado pelo crontab da VPS às 08:00 de
 * America/Fortaleza. Não é rota de usuário: sai do Swagger, não passa pelo JWT e
 * o segredo em `CRON_SECRET` é a única credencial. Sem segredo configurado a
 * rota responde 404, porque um 403 já contaria que ela existe.
 */
@ApiExcludeController()
@Public()
@SkipThrottle()
@Controller('internal/notifications')
export class InternalNotificationsController {
  constructor(
    private readonly digest: WaDigestService,
    private readonly config: ConfigService,
  ) {}

  @Post('daily-digest')
  async dailyDigest(@Headers('x-cron-secret') secret?: string): Promise<WaDigestResult> {
    this.authorize(secret);

    return this.digest.run();
  }

  private authorize(given: string | undefined): void {
    const expected = this.config.get<string>('CRON_SECRET') ?? '';

    if (expected === '') {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Recurso não encontrado.' });
    }

    if (!given || !matches(given, expected)) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Segredo inválido.' });
    }
  }
}

/** Comparação de tempo constante; tamanho diferente já sai antes. */
function matches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);

  return a.length === b.length && timingSafeEqual(a, b);
}
