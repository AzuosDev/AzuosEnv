import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { runAfterResponse } from '../../common/runtime';
import { User } from '../users/schemas/user.schema';
import { WhatsappProviders } from '../whatsapp/providers/whatsapp-providers.service';
import { WhatsappConnectionsService } from '../whatsapp/whatsapp-connections.service';
import { WaAlert, WaAlertDocument } from './schemas/wa-alert.schema';
import {
  MAX_WA_ALERTS_PER_HOUR,
  MAX_WA_ALERT_ATTEMPTS,
  MAX_WA_ALERT_BATCH,
  WA_ALERT_SPACING_MS,
  WA_ALERT_WINDOW_MS,
  WaAlertKind,
  digitsOf,
  frontendBase,
  groupedAlertText,
  topicOfKind,
  topicsOf,
  waAlertBackoffMs,
} from './wa-alert-fields';

/** Um aviso a gravar na caixa de saída. */
export interface WaAlertInput {
  workspaceId: Types.ObjectId;
  userId: Types.ObjectId;
  kind: WaAlertKind;
  text: string;
  conversationId?: Types.ObjectId | null;
}

/**
 * Caixa de saída dos avisos por WhatsApp.
 *
 * Quem produz o aviso só grava a linha e volta: nenhuma falha da Evolution pode
 * travar o webhook do atendimento nem a requisição que mexeu na tarefa. O envio
 * sai daqui, com espaçamento entre disparos, teto por destinatário e tentativas
 * com espera crescente. Na Vercel a drenagem roda no `waitUntil` logo depois da
 * resposta; em host de processo ela corre em segundo plano e o tique dos jobs
 * recolhe o que ficou para trás.
 */
@Injectable()
export class WaAlertsService {
  private readonly logger = new Logger(WaAlertsService.name);

  /** Fila serial fora da Vercel; `settle` é o que o e2e espera. */
  private queue: Promise<void> = Promise.resolve();

  constructor(
    @InjectModel(WaAlert.name) private readonly outbox: Model<WaAlert>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly connections: WhatsappConnectionsService,
    private readonly providers: WhatsappProviders,
    private readonly config: ConfigService,
  ) {}

  frontendUrl(): string {
    return frontendBase(this.config.get<string>('FRONTEND_URL'));
  }

  /**
   * Destinatários que podem mesmo receber: têm número de alerta no perfil e o
   * toggle do assunto ligado. Devolve o número de cada um, já em dígitos.
   */
  async reachable(userIds: Types.ObjectId[], kind: WaAlertKind): Promise<Map<string, string>> {
    const unique = [...new Map(userIds.map((id) => [String(id), id])).values()];

    if (unique.length === 0) {
      return new Map();
    }

    const docs = await this.users
      .find({ _id: { $in: unique }, whatsappAlertPhone: { $nin: [null, ''] } })
      .select('whatsappAlertPhone whatsappAlerts')
      .exec();
    const topic = topicOfKind(kind);
    const reachable = new Map<string, string>();

    for (const doc of docs) {
      const topics = topicsOf(doc.whatsappAlerts);
      const waId = digitsOf(doc.whatsappAlertPhone ?? '');

      if (topics[topic] && waId.length > 0) {
        reachable.set(String(doc._id), waId);
      }
    }

    return reachable;
  }

  /**
   * Grava os avisos e deixa a drenagem para depois da resposta. Quem já vai
   * drenar na sequência passa `flush: false` e evita uma drenagem à toa.
   */
  async queueAlerts(inputs: WaAlertInput[], flush = true): Promise<WaAlertDocument[]> {
    if (inputs.length === 0) {
      return [];
    }

    const byKind = new Map<WaAlertKind, Map<string, string>>();

    for (const kind of new Set(inputs.map((input) => input.kind))) {
      byKind.set(
        kind,
        await this.reachable(
          inputs.filter((input) => input.kind === kind).map((input) => input.userId),
          kind,
        ),
      );
    }

    const rows: WaAlertDocument[] = [];

    for (const input of inputs) {
      const waId = byKind.get(input.kind)?.get(String(input.userId));

      if (!waId) {
        continue;
      }

      rows.push(
        await this.outbox.create({
          workspaceId: input.workspaceId,
          userId: input.userId,
          waId,
          kind: input.kind,
          text: input.text,
          conversationId: input.conversationId ?? null,
          status: 'pending',
          nextAttemptAt: new Date(),
        }),
      );
    }

    if (flush && rows.length > 0) {
      this.flush();
    }

    return rows;
  }

  /** Avisos já enviados para a conversa dentro da janela do cooldown. */
  async inCooldown(conversationId: Types.ObjectId, minutes: number): Promise<boolean> {
    if (minutes <= 0) {
      return false;
    }

    const since = new Date(Date.now() - minutes * 60_000);
    const recent = await this.outbox
      .countDocuments({
        conversationId,
        status: { $ne: 'failed' },
        createdAt: { $gte: since },
      })
      .exec();

    return recent > 0;
  }

  /** Agenda a drenagem sem fazer ninguém esperar por ela. */
  flush(): void {
    runAfterResponse(this.drain().catch(() => 0));
  }

  /** Resolve quando tudo que já foi agendado terminou. Usado pelo e2e. */
  async settle(): Promise<void> {
    await this.queue;
  }

  /**
   * Envia o que está pendente, uma drenagem de cada vez: duas em paralelo leriam
   * a mesma linha pendente e mandariam o aviso duas vezes.
   */
  async drain(now: Date = new Date()): Promise<number> {
    const run = this.queue.then(
      () => this.sweep(now),
      () => this.sweep(now),
    );

    this.queue = run.then(
      () => undefined,
      () => undefined,
    );

    return run;
  }

  /**
   * Uma passada na caixa de saída. Nunca lança por causa do provedor: o que deu
   * errado fica na própria linha.
   */
  private async sweep(now: Date): Promise<number> {
    const pending = await this.outbox
      .find({
        status: 'pending',
        nextAttemptAt: { $ne: null, $lte: now },
        attempts: { $lt: MAX_WA_ALERT_ATTEMPTS },
      })
      .sort({ createdAt: 1 })
      .limit(MAX_WA_ALERT_BATCH)
      .exec();

    if (pending.length === 0) {
      return 0;
    }

    const byUser = new Map<string, WaAlertDocument[]>();

    for (const row of pending) {
      const key = String(row.userId);

      byUser.set(key, [...(byUser.get(key) ?? []), row]);
    }

    let sent = 0;
    let lastSentAt = 0;

    for (const rows of byUser.values()) {
      let budget = Math.max(0, MAX_WA_ALERTS_PER_HOUR - (await this.sentInWindow(rows[0], now)));
      const overflow: WaAlertDocument[] = [];

      for (const row of rows) {
        if (budget === 0) {
          overflow.push(row);
          continue;
        }

        budget -= 1;
        lastSentAt = await this.space(lastSentAt);

        if (await this.attempt(row)) {
          sent += 1;
        }
      }

      if (overflow.length > 0) {
        lastSentAt = await this.space(lastSentAt);

        if (await this.group(overflow)) {
          sent += 1;
        }
      }
    }

    return sent;
  }

  /** Avisos já enviados ao destinatário na última hora. */
  private async sentInWindow(row: WaAlertDocument, now: Date): Promise<number> {
    return this.outbox
      .countDocuments({
        userId: row.userId,
        status: 'sent',
        sentAt: { $gte: new Date(now.getTime() - WA_ALERT_WINDOW_MS) },
      })
      .exec();
  }

  /**
   * Excedentes do teto: as linhas viram `grouped` e sai uma única mensagem
   * dizendo quantas foram, com o link das notificações.
   */
  private async group(rows: WaAlertDocument[]): Promise<boolean> {
    const ids = rows.map((row) => row._id);

    await this.outbox
      .updateMany({ _id: { $in: ids } }, { $set: { status: 'grouped', sentAt: new Date() } })
      .exec();

    const first = rows[0];
    const summary = await this.outbox.create({
      workspaceId: first.workspaceId,
      userId: first.userId,
      waId: first.waId,
      kind: 'grouped',
      text: groupedAlertText(rows.length, this.frontendUrl()),
      conversationId: null,
      status: 'pending',
      nextAttemptAt: new Date(),
    });

    return this.attempt(summary);
  }

  /** Espaçamento mínimo entre dois disparos; devolve quando o envio saiu. */
  private async space(lastSentAt: number): Promise<number> {
    const wait = lastSentAt === 0 ? 0 : WA_ALERT_SPACING_MS - (Date.now() - lastSentAt);

    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }

    return Date.now();
  }

  /** Uma tentativa de envio; o resultado mora na linha, nunca em exceção. */
  private async attempt(row: WaAlertDocument): Promise<boolean> {
    row.attempts += 1;

    try {
      const { credentials } = await this.connections.requireCredentials(row.workspaceId);

      await this.providers
        .forCredentials(credentials)
        .send(credentials, { to: row.waId, type: 'text', text: row.text });

      row.status = 'sent';
      row.sentAt = new Date();
      row.nextAttemptAt = null;
      row.lastError = null;
      await row.save();

      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const retry = row.attempts < MAX_WA_ALERT_ATTEMPTS;

      row.status = retry ? 'pending' : 'failed';
      row.lastError = message;
      row.nextAttemptAt = retry ? new Date(Date.now() + waAlertBackoffMs(row.attempts)) : null;
      await row.save();

      if (!retry) {
        this.logger.warn(`Aviso ${String(row._id)} falhou em definitivo: ${message}`);
      }

      return false;
    }
  }
}
