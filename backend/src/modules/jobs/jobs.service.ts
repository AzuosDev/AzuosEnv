import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AutomationsScheduler } from '../automations/automations.scheduler';
import { CalendarSyncService } from '../calendar/calendar-sync.service';
import { WebhookDeliveryService } from '../integrations/webhooks/webhook-delivery.service';
import { NotificationsScheduler } from '../notifications/notifications.scheduler';
import { RemindersService } from '../notifications/reminders.service';
import { RecurrenceScheduler } from '../tasks/recurrence.scheduler';
import { GoalFoldersService } from '../goals/goal-folders.service';
import { GoalsService } from '../goals/goals.service';
import { PurgeService } from '../trash/purge.service';
import { WaAlertsService } from '../wa-alerts/wa-alerts.service';
import { WhatsappConnectionMonitor } from '../whatsapp/whatsapp-connection.monitor';
import { JobRun } from './schemas/job-run.schema';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * Tolerância do vencimento. Um tique de 15 min que chega 20 s adiantado não
 * pode empurrar um job de hora em hora para o tique seguinte.
 */
const EARLY_TOLERANCE_MS = MINUTE;

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

export interface JobOutcome {
  name: string;
  ms: number;
  error?: string;
}

export interface TickResult {
  ran: JobOutcome[];
  /** Jobs que ainda não venceram, com o que falta em segundos. */
  waiting: { name: string; inSeconds: number }[];
  ms: number;
}

/**
 * Relógio das tarefas de fundo quando o host é serverless.
 *
 * Na Vercel a função não tem relógio confiável: os cron jobs do ScheduleModule
 * só disparam enquanto a instância está viva, e essa CPU é cobrada sem ninguém
 * ter pedido nada. Aqui o relógio vem de fora (um tique HTTP a cada 15 min) e
 * cada job guarda no banco quando rodou pela última vez, então o mesmo código
 * roda nas duas hospedagens: por @Cron no deploy de processo, por tique aqui.
 *
 * Um tique sem job vencido custa uma consulta e nada mais.
 */
@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);

  /**
   * Cada job com o intervalo mínimo entre dois ciclos. `0` significa "todo
   * tique": o próprio job já decide o que está vencido lá dentro (backoff da
   * reentrega, janela do lembrete, data da automação).
   */
  private readonly jobs: { name: string; everyMs: number; run: () => Promise<unknown> }[];

  constructor(
    @InjectModel(JobRun.name) private readonly runs: Model<JobRun>,
    webhooks: WebhookDeliveryService,
    notifications: NotificationsScheduler,
    reminders: RemindersService,
    automations: AutomationsScheduler,
    calendar: CalendarSyncService,
    recurrence: RecurrenceScheduler,
    whatsapp: WhatsappConnectionMonitor,
    waAlerts: WaAlertsService,
    purge: PurgeService,
    goals: GoalsService,
    goalFolders: GoalFoldersService,
  ) {
    this.jobs = [
      { name: 'webhooks', everyMs: 0, run: () => webhooks.runPending() },
      {
        name: 'notifications',
        everyMs: 0,
        run: async () => {
          await notifications.runDueDates();
          await reminders.deliverDue();
        },
      },
      { name: 'automations', everyMs: 0, run: () => automations.runDueTriggers() },
      { name: 'whatsapp-connections', everyMs: 0, run: () => whatsapp.run() },
      { name: 'wa-alerts', everyMs: 0, run: () => waAlerts.drain() },
      { name: 'calendar-sync', everyMs: HOUR, run: () => calendar.syncAll() },
      { name: 'recurrence', everyMs: HOUR, run: () => recurrence.rollOverDue() },
      {
        name: 'trash-purge',
        everyMs: DAY,
        run: async () => {
          await purge.purgeExpired();
          await goals.purgeExpired();
          await goalFolders.purgeExpired();
        },
      },
    ];
  }

  /** Nomes registrados, na ordem em que rodam. Usado pelos testes e pela doc. */
  names(): string[] {
    return this.jobs.map((job) => job.name);
  }

  async tick(now = new Date()): Promise<TickResult> {
    const startedAt = Date.now();
    const state = new Map(
      (await this.runs.find({}, { name: 1, startedAt: 1 }).lean().exec()).map((run) => [
        run.name,
        run.startedAt,
      ]),
    );
    const ran: JobOutcome[] = [];
    const waiting: { name: string; inSeconds: number }[] = [];

    for (const job of this.jobs) {
      const last = state.get(job.name);
      const dueAt = last ? last.getTime() + job.everyMs : 0;

      if (dueAt - EARLY_TOLERANCE_MS > now.getTime()) {
        waiting.push({
          name: job.name,
          inSeconds: Math.round((dueAt - now.getTime()) / 1000),
        });
        continue;
      }

      if (!(await this.claim(job.name, last, now))) {
        continue;
      }

      ran.push(await this.runOne(job));
    }

    return { ran, waiting, ms: Date.now() - startedAt };
  }

  /**
   * Marca o job como rodando antes de rodar. A condição é o `startedAt` que a
   * leitura viu: dois tiques ao mesmo tempo, só um escreve e só um roda.
   */
  private async claim(name: string, last: Date | undefined, now: Date): Promise<boolean> {
    try {
      const claimed = await this.runs
        .findOneAndUpdate(
          last ? { name, startedAt: last } : { name },
          { $set: { startedAt: now, finishedAt: null, durationMs: null, error: null } },
          { upsert: !last },
        )
        .exec();

      return Boolean(claimed) || !last;
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        return false;
      }

      throw error;
    }
  }

  private async runOne(job: { name: string; run: () => Promise<unknown> }): Promise<JobOutcome> {
    const at = Date.now();

    try {
      await job.run();

      const ms = Date.now() - at;

      await this.finish(job.name, ms, null);

      return { name: job.name, ms };
    } catch (error) {
      const ms = Date.now() - at;
      const message = error instanceof Error ? error.message : String(error);

      this.logger.error(`Job ${job.name} falhou: ${message}`);
      await this.finish(job.name, ms, message);

      return { name: job.name, ms, error: message };
    }
  }

  private async finish(name: string, durationMs: number, error: string | null): Promise<void> {
    await this.runs
      .updateOne({ name }, { $set: { finishedAt: new Date(), durationMs, error } })
      .exec();
  }
}
