import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Types } from 'mongoose';
import { verifyBody } from '../integrations/webhooks/webhook-signature';
import { WaCredentials } from './providers/whatsapp.provider';
import {
  WaConnectionWithCredentials,
  WhatsappConnectionsService,
} from './whatsapp-connections.service';
import { WhatsappBotService } from './whatsapp-bot.service';
import { WhatsappContactsService } from './whatsapp-contacts.service';
import { WhatsappConversationsService } from './whatsapp-conversations.service';
import { WhatsappMessagesService } from './whatsapp-messages.service';
import { WaEvolutionDelivery, readEvolutionDelivery } from './whatsapp-evolution-payload';
import { WA_INBOUND_RECEIVED, WaInboundReceivedEvent } from './whatsapp-events';
import { brazilNumberVariants } from './whatsapp-jid';
import { WaWebhookChange, readChanges, readPhoneNumberId } from './whatsapp-payload';
import { WhatsappTeamNumbersService } from './whatsapp-team-numbers.service';

export interface WaWebhookVerification {
  mode: string | undefined;
  verifyToken: string | undefined;
  challenge: string | undefined;
}

export interface WaWebhookRequest {
  rawBody: Buffer | undefined;
  signature: string | undefined;
  body: Record<string, unknown>;
}

/** One delivery of the Evolution, as the public URL carries it. */
export interface WaEvolutionRequest {
  connectionId: string;
  secret: string;
  body: Record<string, unknown>;
}

export interface WaWebhookResult {
  received: true;
  /** Why nothing was queued, when the delivery was accepted but not applied. */
  ignored?: string;
}

/**
 * Public entry point of both providers. The Cloud API checks the signature over
 * the raw body and routes by the phone_number_id; the Evolution routes by the
 * connection in the URL and compares the secret of the URL with the stored hash.
 * Both answer right away and hand the payload to the queue, which runs after the
 * 200, and both are idempotent through the unique index on waMessageId.
 */
@Injectable()
export class WhatsappWebhookService {
  private readonly logger = new Logger(WhatsappWebhookService.name);

  /** Serial queue of the deliveries; `settle` is what the e2e waits on. */
  private queue: Promise<void> = Promise.resolve();

  /**
   * Em host serverless (Vercel) a função pode ser congelada assim que a resposta
   * sai, e o que ficou na fila nunca roda — mensagem perdida em silêncio. Lá o
   * processamento termina antes do 200; o preço é uma resposta mais lenta, que é
   * muito melhor do que uma conversa que não entra.
   */
  private readonly inline = process.env.VERCEL === '1';

  constructor(
    private readonly connections: WhatsappConnectionsService,
    private readonly contacts: WhatsappContactsService,
    private readonly conversations: WhatsappConversationsService,
    private readonly messages: WhatsappMessagesService,
    private readonly bot: WhatsappBotService,
    private readonly teamNumbers: WhatsappTeamNumbersService,
    private readonly events: EventEmitter2,
  ) {}

  /** Handshake of the subscription: the challenge comes back in plain text. */
  async verify(input: WaWebhookVerification): Promise<string> {
    const token = input.verifyToken ?? '';

    if (
      input.mode !== 'subscribe' ||
      token.length === 0 ||
      !(await this.connections.matchesVerifyToken(token))
    ) {
      throw new ForbiddenException({
        code: 'WHATSAPP_VERIFY_FAILED',
        message: 'Verificação do webhook recusada.',
      });
    }

    return input.challenge ?? '';
  }

  /** Validates the delivery of the Cloud API and queues the processing. */
  async receive(request: WaWebhookRequest): Promise<WaWebhookResult> {
    const phoneNumberId = readPhoneNumberId(request.body);

    if (!phoneNumberId) {
      return { received: true, ignored: 'phone-number-missing' };
    }

    const found = await this.connections.byPhoneNumberId(phoneNumberId);

    if (!found) {
      return { received: true, ignored: 'number-not-connected' };
    }

    if (
      !request.rawBody ||
      !verifyBody(request.rawBody, found.appSecret, request.signature ?? undefined)
    ) {
      throw new UnauthorizedException({
        code: 'INVALID_SIGNATURE',
        message: 'Assinatura do webhook inválida.',
      });
    }

    await this.connections.touch(found.connection._id);

    const changes = readChanges(request.body);

    await this.enqueue(() => this.process(found, changes));

    return { received: true };
  }

  /**
   * Validates the delivery of the Evolution and queues the processing. A wrong
   * secret is answered as a 404, the same as an unknown connection: the URL is
   * public, so it must never say which of the two it was.
   */
  async receiveEvolution(request: WaEvolutionRequest): Promise<WaWebhookResult> {
    const found = await this.connections.byWebhookSecret(request.connectionId, request.secret);

    if (!found) {
      throw new NotFoundException({
        code: 'WHATSAPP_NOT_FOUND',
        message: 'Webhook não encontrado.',
      });
    }

    const delivery = readEvolutionDelivery(request.body);

    if (delivery.ignored && delivery.state === null && delivery.qrCode === null) {
      this.logIgnored(delivery);

      return { received: true, ignored: delivery.ignored };
    }

    // Depois do descarte: a Evolution entrega presença, chat e contato a cada
    // momento, e gravar a data do último evento em todos eles custava uma
    // escrita no caminho crítico de cada entrega.
    await this.connections.touch(found.connection._id);

    await this.enqueue(async () => {
      if (delivery.qrCode) {
        await this.connections.applyQrCode(found.connection, delivery.qrCode);
      }

      if (delivery.state) {
        await this.connections.applyState(found.connection, delivery.state);
      }

      await this.process(found, [
        {
          phoneNumberId: '',
          contacts: delivery.contacts,
          messages: delivery.messages,
          statuses: delivery.statuses,
          updates: delivery.updates,
        },
      ]);
    });

    return { received: true };
  }

  /**
   * Entrega aceita e não aplicada. O `messages.update` sem recibo legível é o
   * único caso que merece aviso: é ele que deixaria o tique da mensagem parado.
   */
  private logIgnored(delivery: WaEvolutionDelivery): void {
    if (delivery.ignored === 'no-status') {
      this.logger.warn(
        `Evolution: messages.update sem recibo reconhecido na instância ${delivery.instanceName}.`,
      );

      return;
    }

    this.logger.debug(`Evolution: entrega ignorada (${delivery.ignored}).`);
  }

  /** Resolves once everything already queued has been processed. */
  async settle(): Promise<void> {
    await this.queue;
  }

  private async enqueue(run: () => Promise<void>): Promise<void> {
    const task = this.queue.then(run).catch((error: unknown) => {
      this.logger.error(
        `Falha ao processar o webhook do WhatsApp: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    });

    this.queue = task;

    if (this.inline) {
      await task;
    }
  }

  private async process(
    found: WaConnectionWithCredentials,
    changes: WaWebhookChange[],
  ): Promise<void> {
    const workspaceId = found.connection.workspaceId;

    for (const change of changes) {
      // Um status não depende do outro: os recibos de entrega e leitura de um
      // disparo chegam juntos e são aplicados juntos.
      await Promise.all(
        change.statuses.map((status) => this.messages.applyStatus(workspaceId, status)),
      );

      const profiles = new Map(
        change.contacts.map((contact) => [contact.waId, contact.profileName]),
      );

      for (const message of change.messages) {
        await this.ingest(found.credentials, workspaceId, message, profiles);
      }

      // Depois das mensagens: a edição ou a reação pode vir na mesma entrega
      // da mensagem que ela muda. Nenhuma delas passa pelo bot.
      for (const update of change.updates) {
        await this.messages.applyUpdate(workspaceId, update);
      }
    }
  }

  private async ingest(
    credentials: WaCredentials,
    workspaceId: Types.ObjectId,
    message: WaWebhookChange['messages'][number],
    profiles: Map<string, string>,
  ): Promise<void> {
    // Anti-laço: o número de alerta da equipe nunca vira conversa, nunca chega
    // ao bot e nunca casa com regra. Sem isso o aviso que a equipe recebe
    // voltaria como mensagem de cliente e geraria outro aviso.
    // As duas formas do número brasileiro: o perfil pode ter sido salvo com o
    // nono dígito e o JID chegar sem ele, ou o contrário.
    if (await this.teamNumbers.isTeamNumber(workspaceId, brazilNumberVariants(message.from))) {
      this.logger.debug('Mensagem de número de alerta da equipe ignorada.');

      return;
    }

    const contact = await this.contacts.upsertFromInbound(
      workspaceId,
      message.from,
      profiles.get(message.from) ?? '',
      message.sentAt,
    );
    const { conversation, created } = await this.conversations.openFor(
      workspaceId,
      contact,
      message.sentAt,
    );
    const stored = await this.messages.ingestInbound(conversation, message, credentials);

    if (!stored) {
      return;
    }

    // A conversa e o aviso não dependem um do outro; o tempo real da mensagem
    // já saiu no `ingestInbound`, então aqui só resta o que a tela mostra
    // depois. Em paralelo, a resposta do webhook sai bem mais cedo.
    const [updated] = await Promise.all([
      this.conversations.touchInbound(conversation, message.sentAt, stored._id),
      created && !conversation.assigneeId
        ? this.conversations.notifyNewConversation(conversation, stored.body)
        : this.conversations.notifyInbound(conversation, stored.body),
    ]);

    // The bot answers last, so the message and the notification never wait on it.
    // Com a conversa já atualizada: a janela de 24 h é lida de `lastInboundAt`,
    // que esta mensagem acabou de abrir.
    await this.bot.handleInbound(updated, stored, credentials);

    // Depois do bot: quem ouve o evento precisa do estado em que ele deixou a
    // conversa para saber se ainda há alguém esperando a equipe.
    await this.events.emitAsync(WA_INBOUND_RECEIVED, {
      workspaceId,
      conversationId: conversation._id,
      messageId: stored._id,
      contactId: contact._id,
      preview: stored.body,
      opened: created && !conversation.assigneeId,
    } satisfies WaInboundReceivedEvent);
  }
}
