import { Readable } from 'node:stream';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CursorPage, buildCursorPage, decodeObjectIdCursor } from '../../common/pagination/cursor';
import {
  DEFAULT_PAGE_SIZE,
  PaginationQueryDto,
} from '../../common/pagination/pagination-query.dto';
import { PermissionContext } from '../hierarchy/permission.service';
import { StorageService } from '../storage/storage.service';
import { UploadedFile } from '../collaboration/attachments.service';
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from '../collaboration/collaboration-fields';
import { WhatsappProviders } from './providers/whatsapp-providers.service';
import { WaCredentials, WaOutbound, WaTemplate } from './providers/whatsapp.provider';
import { SendWaMediaDto, SendWaTemplateDto, SendWaTextDto } from './dto/whatsapp.dto';
import { WaContactDocument } from './schemas/wa-contact.schema';
import { WaConversationDocument } from './schemas/wa-conversation.schema';
import { WaMessage, WaMessageDocument } from './schemas/wa-message.schema';
import { openSealedEdit } from './wa-edit-seal';
import { WaInboundMessage, WaInboundStatus, WaMessageUpdate } from './whatsapp-payload';
import { WhatsappBotSettingsService } from './whatsapp-bot-settings.service';
import { WhatsappConnectionsService } from './whatsapp-connections.service';
import { WhatsappContactsService } from './whatsapp-contacts.service';
import { WhatsappConversationsService } from './whatsapp-conversations.service';
import {
  WA_MESSAGE_CREATED,
  WA_MESSAGE_STATUS,
  WA_MESSAGE_UPDATED,
  WaMessageCreatedEvent,
  WaMessageStatusEvent,
  WaMessageUpdatedEvent,
} from './whatsapp-events';
import {
  WA_MESSAGE_STATUSES,
  WaAccessLevel,
  WaMessageStatus,
  WaMessageType,
  isStatusAhead,
  isWaMediaType,
  isWindowOpen,
  waCapabilities,
} from './whatsapp-fields';

/** Media types the Cloud API accepts, by the kind of the file. */
function mediaTypeOf(mime: string): WaMessageType {
  if (mime.startsWith('image/')) {
    return mime === 'image/webp' ? 'sticker' : 'image';
  }

  if (mime.startsWith('audio/')) {
    return 'audio';
  }

  if (mime.startsWith('video/')) {
    return 'video';
  }

  return 'document';
}

/** Messages of a conversation: the history, what we send and what Meta sends us. */
@Injectable()
export class WhatsappMessagesService {
  private readonly logger = new Logger(WhatsappMessagesService.name);

  constructor(
    @InjectModel(WaMessage.name) private readonly model: Model<WaMessage>,
    private readonly conversations: WhatsappConversationsService,
    private readonly contacts: WhatsappContactsService,
    private readonly connections: WhatsappConnectionsService,
    private readonly botSettings: WhatsappBotSettingsService,
    private readonly providers: WhatsappProviders,
    private readonly storage: StorageService,
    private readonly events: EventEmitter2,
  ) {}

  windowClosed(): ConflictException {
    return new ConflictException({
      code: 'WINDOW_CLOSED',
      message: 'A janela de 24 h fechou; use um template aprovado.',
    });
  }

  async list(
    ctx: PermissionContext,
    level: WaAccessLevel,
    conversationId: Types.ObjectId,
    query: PaginationQueryDto,
  ): Promise<CursorPage<WaMessageDocument>> {
    const conversation = await this.conversations.require(ctx, level, conversationId);
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const filter: Record<string, unknown> = {
      workspaceId: ctx.workspaceId,
      conversationId: conversation._id,
    };

    if (query.cursor) {
      filter._id = { $lt: decodeObjectIdCursor(query.cursor) };
    }

    const docs = await this.model
      .find(filter)
      .sort({ _id: -1 })
      .limit(limit + 1)
      .exec();

    return buildCursorPage(docs, limit, (doc) => ({ id: String(doc._id) }));
  }

  /**
   * Bytes of the file of a message, so the front can show the image, play the
   * audio or save the document. The scope of the level is checked through the
   * conversation, and the storage key never leaves the API.
   */
  async media(
    ctx: PermissionContext,
    level: WaAccessLevel,
    messageId: Types.ObjectId,
  ): Promise<{ stream: Readable; mime: string; filename: string; size: number }> {
    const message = await this.model
      .findOne({ _id: messageId, workspaceId: ctx.workspaceId })
      .select('+media.storageKey')
      .exec();

    if (!message?.media?.storageKey) {
      throw this.mediaNotFound();
    }

    // Reaches the conversation only through `require`: an attendant must not
    // read the file of a thread that is not theirs.
    await this.conversations.require(ctx, level, message.conversationId);

    const stream = await this.storage.read(message.media.storageKey).catch(() => null);

    if (!stream) {
      throw this.mediaNotFound();
    }

    return {
      stream,
      mime: message.media.mime || 'application/octet-stream',
      filename: message.media.filename || String(message._id),
      size: message.media.size,
    };
  }

  private mediaNotFound(): NotFoundException {
    return new NotFoundException({
      code: 'WHATSAPP_MEDIA_NOT_FOUND',
      message: 'Arquivo da mensagem não encontrado.',
    });
  }

  async templates(workspaceId: Types.ObjectId): Promise<WaTemplate[]> {
    const { credentials } = await this.connections.requireCredentials(workspaceId);

    return this.providers.forCredentials(credentials).templates(credentials);
  }

  async sendText(
    ctx: PermissionContext,
    level: WaAccessLevel,
    conversationId: Types.ObjectId,
    dto: SendWaTextDto,
  ): Promise<WaMessageDocument> {
    const { conversation, contact, credentials } = await this.prepare(ctx, level, conversationId);

    this.requireWindow(conversation, credentials);

    const waMessageId = await this.providers.forCredentials(credentials).send(credentials, {
      to: contact.waId,
      type: 'text',
      text: dto.text,
      replyTo: dto.replyTo ?? null,
    });

    return this.recordOutbound(ctx, conversation, {
      waMessageId,
      type: 'text',
      body: dto.text,
      replyTo: dto.replyTo ?? null,
    });
  }

  async sendMedia(
    ctx: PermissionContext,
    level: WaAccessLevel,
    conversationId: Types.ObjectId,
    file: UploadedFile | undefined,
    dto: SendWaMediaDto,
  ): Promise<WaMessageDocument> {
    if (!file) {
      throw new BadRequestException({ code: 'FILE_REQUIRED', message: 'Envie um arquivo.' });
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      throw new BadRequestException({
        code: 'FILE_TOO_LARGE',
        message: `O arquivo passa do limite de ${MAX_UPLOAD_MB} MB.`,
      });
    }

    const { conversation, contact, credentials } = await this.prepare(ctx, level, conversationId);

    this.requireWindow(conversation, credentials);

    const type = mediaTypeOf(file.mimetype);
    // The file goes with the message: the Cloud API uploads it first and the
    // Evolution carries it inline, and each provider knows which of the two.
    const waMessageId = await this.providers.forCredentials(credentials).send(credentials, {
      to: contact.waId,
      type,
      file: { filename: file.originalname, mime: file.mimetype, buffer: file.buffer },
      caption: dto.caption,
      filename: file.originalname,
      replyTo: dto.replyTo ?? null,
    });
    const stored = await this.storage.save({
      workspaceId: String(ctx.workspaceId),
      filename: file.originalname,
      mimeType: file.mimetype,
      buffer: file.buffer,
    });

    return this.recordOutbound(ctx, conversation, {
      waMessageId,
      type,
      body: dto.caption ?? '',
      replyTo: dto.replyTo ?? null,
      media: {
        storageKey: stored.key,
        mime: file.mimetype,
        caption: dto.caption ?? '',
        filename: file.originalname,
        size: stored.size,
      },
    });
  }

  /** Template of the WABA: the only thing that reaches a closed window. */
  async sendTemplate(
    ctx: PermissionContext,
    level: WaAccessLevel,
    conversationId: Types.ObjectId,
    dto: SendWaTemplateDto,
  ): Promise<WaMessageDocument> {
    const { conversation, contact, credentials } = await this.prepare(ctx, level, conversationId);

    if (!waCapabilities(credentials.provider).templates) {
      throw new ConflictException({
        code: 'WHATSAPP_TEMPLATES_UNSUPPORTED',
        message: 'Este provedor envia mensagem livre e não usa template.',
      });
    }

    const variables = dto.variables ?? [];
    const waMessageId = await this.providers.forCredentials(credentials).send(credentials, {
      to: contact.waId,
      type: 'template',
      template: { name: dto.name, language: dto.language, variables },
    });

    return this.recordOutbound(ctx, conversation, {
      waMessageId,
      type: 'template',
      body: dto.name,
      replyTo: null,
      payload: { name: dto.name, language: dto.language, variables },
    });
  }

  /** Inbound messages of the conversation; 1 means the contact just arrived. */
  async countInbound(conversation: WaConversationDocument): Promise<number> {
    return this.model
      .countDocuments({
        workspaceId: conversation.workspaceId,
        conversationId: conversation._id,
        direction: 'inbound',
      })
      .exec();
  }

  /**
   * Answer of the bot. It never pauses itself and it stays quiet when the contact
   * opted out or the 24 h window is closed.
   */
  async sendFromBot(
    conversation: WaConversationDocument,
    contact: WaContactDocument,
    credentials: WaCredentials,
    outbound: Omit<WaOutbound, 'to'>,
  ): Promise<WaMessageDocument | null> {
    if (contact.optOut || !this.windowOpenFor(conversation, credentials)) {
      return null;
    }

    const waMessageId = await this.providers
      .forCredentials(credentials)
      .send(credentials, { ...outbound, to: contact.waId });
    const sentAt = new Date();
    const created = await this.model.create({
      workspaceId: conversation.workspaceId,
      conversationId: conversation._id,
      waMessageId,
      direction: 'outbound',
      type: outbound.type,
      body: outbound.text ?? outbound.interactive?.body ?? outbound.caption ?? '',
      media: outbound.mediaLink
        ? {
            mime: outbound.mediaMime ?? '',
            caption: outbound.caption ?? '',
            filename: outbound.filename ?? '',
          }
        : null,
      payload: outbound.interactive ? { ...outbound.interactive } : null,
      replyTo: null,
      status: 'sent',
      authorId: null,
      fromBot: true,
      sentAt,
    });

    await Promise.all([
      this.conversations.touchOutbound(conversation, sentAt, 0, created._id),
      this.contacts.touch(conversation.contactId, sentAt),
      this.emitCreated(created),
    ]);

    return created;
  }

  /**
   * Writes an inbound message. The unique index on waMessageId is what makes the
   * webhook idempotent: a repeated delivery answers null and nothing else runs.
   */
  async ingestInbound(
    conversation: WaConversationDocument,
    message: WaInboundMessage,
    credentials: WaCredentials,
  ): Promise<WaMessageDocument | null> {
    const media = isWaMediaType(message.type)
      ? await this.fetchMedia(conversation.workspaceId, message, credentials)
      : null;

    try {
      const created = await this.model.create({
        workspaceId: conversation.workspaceId,
        conversationId: conversation._id,
        waMessageId: message.waMessageId,
        direction: 'inbound',
        type: message.type,
        body: message.body,
        media,
        payload: message.payload,
        replyTo: message.replyTo,
        messageSecret: message.messageSecret,
        status: 'delivered',
        sentAt: message.sentAt,
      });

      await this.emitCreated(created);

      return created;
    } catch (error) {
      if (isDuplicateKey(error)) {
        return null;
      }

      throw error;
    }
  }

  /**
   * Edição, exclusão pelo cliente e reação sobre uma mensagem já gravada. Nada
   * disso cria mensagem nova, e nada disso chega ao bot. Mensagem original que
   * não existe (ou que já foi apagada) é ignorada sem erro: a entrega pode ser
   * mais antiga do que a conversa guardada aqui.
   */
  async applyUpdate(
    workspaceId: Types.ObjectId,
    update: WaMessageUpdate,
  ): Promise<WaMessageDocument | null> {
    const message = await this.model
      .findOne({ workspaceId, waMessageId: update.targetId })
      .select('+media.storageKey +messageSecret')
      .exec();

    if (!message || message.revokedAt) {
      this.logger.debug(`Mudança sem mensagem para aplicar (${update.targetId}).`);

      return null;
    }

    if (update.kind === 'reaction') {
      const others = message.reactions.filter((one) => one.from !== update.from);

      message.reactions =
        update.body.length > 0
          ? [...others, { emoji: update.body, from: update.from, at: update.at }]
          : others;
    } else if (update.kind === 'edit') {
      // A edição cifrada traz o texto no envelope; o `messageSecret` que o abre
      // está nesta mensagem. Sem ele (ou sem conseguir abrir), fica só o
      // carimbo de editada: é melhor avisar o atendente do que mentir.
      const body = update.sealed
        ? openSealedEdit(message.messageSecret, update.sealed, update.targetId)
        : update.body;

      if (body.length > 0 && message.body === body) {
        return null;
      }

      if (body.length > 0) {
        message.body = body;
      }

      message.editedAt = update.at;
    } else {
      await this.eraseMedia(message);

      message.revokedAt = update.at;
      message.body = '';
      message.media = null;
      message.payload = null;
    }

    await message.save();
    await this.events.emitAsync(WA_MESSAGE_UPDATED, {
      workspaceId,
      conversationId: message.conversationId,
      messageId: message._id,
      kind: update.kind,
      preview: message.body.slice(0, 120),
      message: publicMessage(message),
    } satisfies WaMessageUpdatedEvent);

    return message;
  }

  /** Arquivo da mensagem que o cliente apagou: sai do storage junto. */
  private async eraseMedia(message: WaMessageDocument): Promise<void> {
    const key = message.media?.storageKey;

    if (!key) {
      return;
    }

    await this.storage.remove(key).catch((error: unknown) => {
      this.logger.warn(
        `Não foi possível apagar o arquivo da mensagem: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    });
  }

  /** Applies a status callback; the status never walks back. */
  async applyStatus(
    workspaceId: Types.ObjectId,
    update: WaInboundStatus,
  ): Promise<WaMessageDocument | null> {
    // Uma escrita condicional em vez de ler, comparar e gravar: o filtro já
    // recusa o status que andaria para trás, então o callback da Evolution sai
    // com uma ida ao banco só — é o evento mais frequente do módulo.
    const message = await this.model
      .findOneAndUpdate(
        {
          workspaceId,
          waMessageId: update.waMessageId,
          status: { $in: statusesBehind(update.status) },
        },
        { $set: { status: update.status, error: update.error } },
        { returnDocument: 'after' },
      )
      .exec();

    if (!message) {
      // Recibo de uma mensagem que não é nossa, ou que já está mais adiante.
      this.logger.debug(
        `Recibo ${update.status} sem mensagem para aplicar (${update.waMessageId}).`,
      );

      return null;
    }

    await this.events.emitAsync(WA_MESSAGE_STATUS, {
      workspaceId,
      conversationId: message.conversationId,
      messageId: message._id,
      status: message.status,
      error: update.error?.message ?? null,
    } satisfies WaMessageStatusEvent);

    return message;
  }

  /** Tells the provider the conversation was opened, so the contact sees the blue ticks. */
  async markReadOnProvider(conversation: WaConversationDocument): Promise<void> {
    const last = await this.model
      .findOne({
        workspaceId: conversation.workspaceId,
        conversationId: conversation._id,
        direction: 'inbound',
        waMessageId: { $ne: null },
      })
      .sort({ _id: -1 })
      .exec();

    if (!last?.waMessageId) {
      return;
    }

    try {
      const { credentials } = await this.connections.requireCredentials(conversation.workspaceId);

      await this.providers.forCredentials(credentials).markRead(credentials, last.waMessageId);
    } catch (error) {
      this.logger.warn(
        `Não foi possível marcar como lida no WhatsApp: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /** Downloads the file of an inbound message into the StorageService. */
  private async fetchMedia(
    workspaceId: Types.ObjectId,
    message: WaInboundMessage,
    credentials: WaCredentials,
  ): Promise<Record<string, unknown> | null> {
    if (!message.mediaId) {
      return null;
    }

    const file = await this.providers.forCredentials(credentials).inboundMedia(credentials, {
      waMessageId: message.waMessageId,
      mediaId: message.mediaId,
      base64: message.mediaBase64,
      mime: message.mime,
    });

    if (!file) {
      return { mediaId: message.mediaId, mime: message.mime ?? '', caption: message.caption };
    }

    const mime = message.mime ?? file.mime;
    const filename = message.filename || `${message.waMessageId}${extensionOf(mime)}`;
    const stored = await this.storage.save({
      workspaceId: String(workspaceId),
      filename,
      mimeType: mime,
      buffer: file.buffer,
    });

    return {
      storageKey: stored.key,
      mime,
      caption: message.caption,
      filename,
      size: stored.size,
      mediaId: message.mediaId,
    };
  }

  /** 24 h window of the Cloud API; the Evolution sends whenever it wants to. */
  private windowOpenFor(conversation: WaConversationDocument, credentials: WaCredentials): boolean {
    return !waCapabilities(credentials.provider).window || isWindowOpen(conversation.lastInboundAt);
  }

  private requireWindow(conversation: WaConversationDocument, credentials: WaCredentials): void {
    if (!this.windowOpenFor(conversation, credentials)) {
      throw this.windowClosed();
    }
  }

  private async recordOutbound(
    ctx: PermissionContext,
    conversation: WaConversationDocument,
    input: {
      waMessageId: string;
      type: WaMessageType;
      body: string;
      replyTo: string | null;
      media?: Record<string, unknown>;
      payload?: Record<string, unknown>;
    },
  ): Promise<WaMessageDocument> {
    const sentAt = new Date();
    const created = await this.model.create({
      workspaceId: ctx.workspaceId,
      conversationId: conversation._id,
      waMessageId: input.waMessageId,
      direction: 'outbound',
      type: input.type,
      body: input.body,
      media: input.media ?? null,
      payload: input.payload ?? null,
      replyTo: input.replyTo,
      status: 'sent',
      authorId: ctx.userId,
      sentAt,
    });

    // An attendant answering holds the bot back for the configured minutes.
    const pauseMinutes = await this.botSettings.pauseMinutesFor(ctx.workspaceId);

    // Nada aqui depende do outro: em paralelo a resposta do envio sai antes.
    await Promise.all([
      this.conversations.touchOutbound(conversation, sentAt, pauseMinutes, created._id),
      this.contacts.touch(conversation.contactId, sentAt),
      this.emitCreated(created),
    ]);

    return created;
  }

  private async emitCreated(message: WaMessageDocument): Promise<void> {
    await this.events.emitAsync(WA_MESSAGE_CREATED, {
      workspaceId: message.workspaceId,
      conversationId: message.conversationId,
      messageId: message._id,
      direction: message.direction,
      type: message.type,
      preview: message.body.slice(0, 120),
      authorId: message.authorId,
      message: publicMessage(message),
    } satisfies WaMessageCreatedEvent);
  }

  /** Conversation, contact and credentials of a send, with the opt-out checked. */
  private async prepare(
    ctx: PermissionContext,
    level: WaAccessLevel,
    conversationId: Types.ObjectId,
  ): Promise<{
    conversation: WaConversationDocument;
    contact: WaContactDocument;
    credentials: WaCredentials;
  }> {
    // A credencial não depende da conversa: as duas consultas vão juntas, e só
    // o contato espera (o id dele vem da conversa).
    const [conversation, { credentials }] = await Promise.all([
      this.conversations.require(ctx, level, conversationId),
      this.connections.requireCredentials(ctx.workspaceId),
    ]);
    const contact = await this.contacts.require(ctx, conversation.contactId);

    if (contact.optOut) {
      throw new ConflictException({
        code: 'WHATSAPP_CONTACT_OPTED_OUT',
        message: 'Este contato pediu para não receber mensagens.',
      });
    }

    return { conversation, contact, credentials };
  }
}

function extensionOf(mime: string): string {
  const map: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'audio/ogg': '.ogg',
    'audio/mpeg': '.mp3',
    'video/mp4': '.mp4',
    'application/pdf': '.pdf',
  };

  return map[mime] ?? '';
}

/** Status que ficam atrás deste: só eles podem ser sobrescritos por ele. */
function statusesBehind(next: WaMessageStatus): WaMessageStatus[] {
  return WA_MESSAGE_STATUSES.filter((status) => isStatusAhead(status, next));
}

/**
 * Mensagem como a API a devolve. A chave do storage é `select: false`, então
 * ela não vem do banco — mas o documento recém-criado a tem em memória, e o
 * evento de tempo real sai para o navegador: aqui ela é removida sempre.
 */
function publicMessage(message: WaMessageDocument): Record<string, unknown> {
  const json = message.toJSON() as unknown as Record<string, unknown>;
  const media = json.media;

  // Segredo da edição cifrada: nunca sai daqui, nem na API nem no tempo real.
  delete json.messageSecret;

  if (media && typeof media === 'object') {
    delete (media as Record<string, unknown>).storageKey;
  }

  return json;
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: number }).code === 11000;
}
