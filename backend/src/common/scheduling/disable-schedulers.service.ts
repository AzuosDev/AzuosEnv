import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { schedulersEnabled } from '../runtime';

/**
 * Desliga os cron jobs quando o host é serverless.
 *
 * Na Vercel a instância continua viva depois da resposta, então os jobs do
 * ScheduleModule seguem disparando sozinhos e cada tique vira Active CPU
 * cobrada sem ninguém ter pedido nada (medido: ~0,5 s de CPU por minuto de
 * instância parada). Pior: como a instância morre a qualquer momento, o
 * agendamento nunca foi confiável ali — quem precisa de relógio é o deploy de
 * processo (Docker/Railway) ou uma chamada externa à rota do job.
 *
 * Os jobs são montados pelo ScheduleModule no bootstrap; este provider roda
 * depois e os remove. O ScheduleModule continua importado porque os schedulers
 * dinâmicos (automações e agentes de IA) injetam o SchedulerRegistry.
 *
 * `SCHEDULERS=on` força o comportamento de sempre, inclusive na Vercel.
 */
@Injectable()
export class DisableSchedulersService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DisableSchedulersService.name);

  constructor(private readonly registry: SchedulerRegistry) {}

  onApplicationBootstrap(): void {
    if (schedulersEnabled()) {
      return;
    }

    let removed = 0;

    for (const name of [...this.registry.getCronJobs().keys()]) {
      this.registry.deleteCronJob(name);
      removed += 1;
    }

    for (const name of [...this.registry.getIntervals()]) {
      this.registry.deleteInterval(name);
      removed += 1;
    }

    for (const name of [...this.registry.getTimeouts()]) {
      this.registry.deleteTimeout(name);
      removed += 1;
    }

    this.logger.log(`Host serverless: ${String(removed)} tarefas agendadas desligadas.`);
  }
}
