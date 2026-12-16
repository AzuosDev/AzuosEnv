import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CursorPage, buildCursorPage, decodeCursor } from '../../common/pagination/cursor';
import { DEFAULT_PAGE_SIZE } from '../../common/pagination/pagination-query.dto';
import { escapeRegex } from '../../common/utils/regex';
import { PermissionContext } from '../hierarchy/permission.service';
import { NotificationsService } from '../notifications/notifications.service';
import { WorkspaceMember } from '../workspaces/schemas/workspace-member.schema';
import {
  AssignWaConversationDto,
  WaConversationQueryDto,
  WaModeDto,
  WaPriorityDto,
} from './dto/whatsapp.dto';
import { WaContactDocument } from './schemas/wa-contact.schema';
import { WaConversation, WaConversationDocument } from './schemas/wa-conversation.schema';
import { WaMessage, WaMessageDocument } from './schemas/wa-message.schema';
import { WhatsappAccessService } from './whatsapp-access.service';
import { WhatsappContactsService } from './whatsapp-contacts.service';
import {
  WA_CONVERSATION_ASSIGNED,
  WA_CONVERSATION_HANDOFF,
  WA_CONVERSATION_UPDATED,
  WaConversationAssignedEvent,
  WaConversationHandoffEvent,
  WaConversationUpdatedEvent,
} from './whatsapp-events';
import { MAX_WA_SCAN, WaAccessLevel, hasWaLevelAtLeast } from './whatsapp-fields';

/**
 * Conversation of the list with what a row of the inbox shows: the contact and
 * the last message. Flat, so the conversation keeps the shape of the document.
 */
export interface WaConversationItem extends Record<string, unknown> {
  contact: WaContactDocument | null;
  lastMessage: WaMessageDocument | null;
}

/**
 * Conversations of the module. An `atendente` only reaches what is assigned to
 * them plus the queue with no owner; `supervisor` and above reach everything.
 */
@Injectable()
export class WhatsappConversationsService {
  private readonly logger = new Logger(WhatsappConversationsService.name);

  constructor(
    @InjectModel(WaConversation.name) private readonly model: Model<WaConversation>,
    @InjectModel(WaMessage.name) private readonly messages: Model<WaMessage>,
    @InjectModel(WorkspaceMember.name) private readonly members: Model<WorkspaceMember>,
    private readonly access: WhatsappAccessService,
    private readonly contacts: WhatsappContactsService,
    private readonly notifications: NotificationsService,
    private readonly events: EventEmitter2,
  ) {}

  conversationNotFound(): NotFoundException {
    return new NotFoundException({
      code: 'WHATSAPP_CONVERSATION_NOT_FOUND',
      message: 'Conversa não encontrada.',
    });
  }

  async list(
    ctx: PermissionContext,
    level: WaAccessLevel,
    query: WaConversationQueryDto,
  ): Promise<CursorPage<WaConversationItem>> {
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    // Each part is its own clause of the $and: the scope of the level, the
    // filter, the search and the cursor all use $or and would overwrite each
    // other in a single object.
    const clauses = [
      { workspaceId: ctx.workspaceId },
      this.scopeOf(ctx, level),
      this.filterOf(ctx, query.filter ?? 'open'),
      await this.searchOf(ctx, query.q),
      ...(query.cursor ? [afterCursor(query.cursor)] : []),
    ].filter((clause) => Object.keys(clause).length > 0);
    const filter = { $and: clauses };

    // The inbox is ordered by the last message, as any WhatsApp is; the cursor
    // carries the date plus the id so a tie never repeats or skips a row.
    const docs = await this.model
      .find(filter)
      .sort({ lastMessageAt: -1, _id: -1 })
      .limit(limit + 1)
      .exec();
    const page = buildCursorPage(docs, limit, (doc) => ({
      at: doc.lastMessageAt ? doc.lastMessageAt.toISOString() : '',
      id: String(doc._id),
    }));

    return { items: await this.decorate(ctx.workspaceId, page.items), nextCursor: page.nextCursor };
  }

  /**
   * Unread messages the requester can reach, for the badge of the global
   * navigation: one number, summed by the database.
   */
  async unreadTotal(ctx: PermissionContext, level: WaAccessLevel): Promise<number> {
    const clauses = [
      { workspaceId: ctx.workspaceId, status: { $ne: 'closed' }, unreadCount: { $gt: 0 } },
      this.scopeOf(ctx, level),
    ].filter((clause) => Object.keys(clause).length > 0);
    const [row] = await this.model
      .aggregate<{ total: number }>([
        { $match: { $and: clauses } },
        { $group: { _id: null, total: { $sum: '$unreadCount' } } },
      ])
      .exec();

    return row?.total ?? 0;
  }

  /** Adds to each conversation the contact and the last message of the thread. */
  async decorate(
    workspaceId: Types.ObjectId,
    docs: WaConversationDocument[],
  ): Promise<WaConversationItem[]> {
    if (docs.length === 0) {
      return [];
    }

    // A última mensagem vem por `_id` (consulta indexada). O agrupamento antigo
    // varria o histórico das 25 conversas da página a cada abertura da lista;
    // agora ele sobra só para as conversas gravadas antes do `lastMessageId`.
    const known = docs.filter((doc) => doc.lastMessageId);
    const legacy = docs.filter((doc) => !doc.lastMessageId);
    const [contacts, byId, grouped] = await Promise.all([
      this.contacts.byIds(
        workspaceId,
        docs.map((doc) => doc.contactId),
      ),
      this.messagesByIds(
        workspaceId,
        known.map((doc) => doc.lastMessageId as Types.ObjectId),
      ),
      legacy.length > 0
        ? this.lastMessagesOf(
            workspaceId,
            legacy.map((doc) => doc._id),
          )
        : Promise.resolve(new Map<string, WaMessageDocument>()),
    ]);
    const last = new Map<string, WaMessageDocument>(grouped);

    for (const doc of known) {
      const message = byId.get(String(doc.lastMessageId));

      if (message) {
        last.set(String(doc._id), message);
      }
    }

    return docs.map((doc) => ({
      ...doc.toJSON(),
      contact: contacts.get(String(doc.contactId)) ?? null,
      lastMessage: last.get(String(doc._id)) ?? null,
    }));
  }

  /** Mensagens da página por id, já sem a chave do storage (`select: false`). */
  private async messagesByIds(
    workspaceId: Types.ObjectId,
    ids: Types.ObjectId[],
  ): Promise<Map<string, WaMessageDocument>> {
    if (ids.length === 0) {
      return new Map();
    }

    const docs = await this.messages.find({ workspaceId, _id: { $in: ids } }).exec();

    return new Map(docs.map((doc) => [String(doc._id), doc]));
  }

  /**
   * Last message of each conversation of the page, in a single aggregation. The
   * storage key is unset here because the aggregation ignores `select: false`.
   */
  private async lastMessagesOf(
    workspaceId: Types.ObjectId,
    conversationIds: Types.ObjectId[],
  ): Promise<Map<string, WaMessageDocument>> {
    const rows = await this.messages
      .aggregate<{ _id: Types.ObjectId; last: Record<string, unknown> }>([
        { $match: { workspaceId, conversationId: { $in: conversationIds } } },
        { $sort: { _id: -1 } },
        { $group: { _id: '$conversationId', last: { $first: '$$ROOT' } } },
        { $unset: 'last.media.storageKey' },
      ])
      .exec();

    return new Map(rows.map((row) => [String(row._id), this.messages.hydrate(row.last)]));
  }

  /** The conversation plus the level, enforcing the scope of the requester. */
  async require(
    ctx: PermissionContext,
    level: WaAccessLevel,
    conversationId: Types.ObjectId,
  ): Promise<WaConversationDocument> {
    const conversation = await this.model
      .findOne({
        _id: conversationId,
        workspaceId: ctx.workspaceId,
        ...this.scopeOf(ctx, level),
      })
      .exec();

    if (!conversation) {
      throw this.conversationNotFound();
    }

    return conversation;
  }

  async markRead(
    ctx: PermissionContext,
    level: WaAccessLevel,
    conversationId: Types.ObjectId,
  ): Promise<WaConversationDocument> {
    return this.change(ctx, level, conversationId, { $set: { unreadCount: 0 } });
  }

  /**
   * Uma escrita só: o filtro já é o do `require`, então ler a conversa antes
   * para gravar depois seria uma ida ao banco a mais em cada ação do cabeçalho.
   * Conversa fora do alcance do nível não casa com o filtro e responde 404.
   */
  private async change(
    ctx: PermissionContext,
    level: WaAccessLevel,
    conversationId: Types.ObjectId,
    update: Record<string, unknown>,
  ): Promise<WaConversationDocument> {
    const conversation = await this.model
      .findOneAndUpdate(
        { _id: conversationId, workspaceId: ctx.workspaceId, ...this.scopeOf(ctx, level) },
        update,
        { returnDocument: 'after' },
      )
      .exec();

    if (!conversation) {
      throw this.conversationNotFound();
    }

    await this.emitUpdated(conversation);

    return conversation;
  }

  async assign(
    ctx: PermissionContext,
    level: WaAccessLevel,
    conversationId: Types.ObjectId,
    dto: AssignWaConversationDto,
  ): Promise<WaConversationDocument> {
    const conversation = await this.require(ctx, level, conversationId);
    const assigneeId = dto.assigneeId ? new Types.ObjectId(dto.assigneeId) : null;

    // An attendant only takes a conversation for themselves or gives it back.
    if (
      !hasWaLevelAtLeast(level, 'supervisor') &&
      assigneeId !== null &&
      String(assigneeId) !== String(ctx.userId)
    ) {
      throw new BadRequestException({
        code: 'WHATSAPP_ASSIGNEE_NOT_ALLOWED',
        message: 'Atendente só pode assumir a conversa para si.',
      });
    }

    if (assigneeId) {
      await this.requireMember(ctx, assigneeId);
    }

    const changed = String(conversation.assigneeId ?? '') !== String(assigneeId ?? '');

    conversation.assigneeId = assigneeId;

    if (assigneeId && conversation.status === 'closed') {
      conversation.status = 'open';
      conversation.closedAt = null;
      conversation.closedBy = null;
    }

    await conversation.save();
    await this.emitUpdated(conversation);

    if (changed && assigneeId && String(assigneeId) !== String(ctx.userId)) {
      await this.notifyAssignee(conversation, assigneeId, ctx.userId);
    }

    return conversation;
  }

  async setPriority(
    ctx: PermissionContext,
    level: WaAccessLevel,
    conversationId: Types.ObjectId,
    dto: WaPriorityDto,
  ): Promise<WaConversationDocument> {
    return this.change(ctx, level, conversationId, { $set: { priority: dto.priority } });
  }

  async setMode(
    ctx: PermissionContext,
    level: WaAccessLevel,
    conversationId: Types.ObjectId,
    dto: WaModeDto,
  ): Promise<WaConversationDocument> {
    return this.change(ctx, level, conversationId, {
      $set: {
        mode: dto.mode,
        botPausedUntil: dto.botPausedUntil ? new Date(dto.botPausedUntil) : null,
      },
    });
  }

  async close(
    ctx: PermissionContext,
    level: WaAccessLevel,
    conversationId: Types.ObjectId,
  ): Promise<WaConversationDocument> {
    return this.change(ctx, level, conversationId, {
      $set: {
        status: 'closed',
        closedAt: new Date(),
        closedBy: ctx.userId,
        unreadCount: 0,
      },
    });
  }

  async reopen(
    ctx: PermissionContext,
    level: WaAccessLevel,
    conversationId: Types.ObjectId,
  ): Promise<WaConversationDocument> {
    return this.change(ctx, level, conversationId, {
      $set: { status: 'open', closedAt: null, closedBy: null },
    });
  }

  /** Conversation of the contact that is not closed, created when there is none. */
  async openFor(
    workspaceId: Types.ObjectId,
    contact: WaContactDocument,
    at: Date,
  ): Promise<{ conversation: WaConversationDocument; created: boolean }> {
    const existing = await this.model
      .findOne({ workspaceId, contactId: contact._id, status: { $ne: 'closed' } })
      .sort({ _id: -1 })
      .exec();

    if (existing) {
      return { conversation: existing, created: false };
    }

    const conversation = await this.model.create({
      workspaceId,
      contactId: contact._id,
      status: 'open',
      lastMessageAt: at,
    });

    return { conversation, created: true };
  }

  /**
   * Records an inbound message on the conversation and opens the 24 h window.
   * Uma escrita atômica: `$inc` no não lido nunca perde contagem quando duas
   * mensagens chegam juntas, e é uma ida ao banco em vez de ler-gravar.
   */
  async touchInbound(
    conversation: WaConversationDocument,
    at: Date,
    lastMessageId: Types.ObjectId | null = null,
  ): Promise<WaConversationDocument> {
    const set: Record<string, unknown> = { lastMessageAt: at, lastInboundAt: at };

    if (lastMessageId) {
      set.lastMessageId = lastMessageId;
    }

    if (conversation.status === 'closed') {
      set.status = 'open';
      set.closedAt = null;
      set.closedBy = null;
    }

    return this.bump(conversation, { $set: set, $inc: { unreadCount: 1 } });
  }

  /**
   * Records an outbound message; the conversation starts waiting for the answer.
   * `pauseMinutes` above zero is an attendant answering, which holds the bot back.
   */
  async touchOutbound(
    conversation: WaConversationDocument,
    at: Date,
    pauseMinutes = 0,
    lastMessageId: Types.ObjectId | null = null,
  ): Promise<WaConversationDocument> {
    const set: Record<string, unknown> = { lastMessageAt: at };

    if (lastMessageId) {
      set.lastMessageId = lastMessageId;
    }

    if (conversation.status !== 'closed') {
      set.status = 'waiting';
    }

    if (pauseMinutes > 0 && conversation.mode === 'bot') {
      set.botPausedUntil = new Date(at.getTime() + pauseMinutes * 60_000);
    }

    return this.bump(conversation, { $set: set });
  }

  /** Escrita da conversa fora de requisição (webhook e bot), com o evento. */
  private async bump(
    conversation: WaConversationDocument,
    update: Record<string, unknown>,
  ): Promise<WaConversationDocument> {
    const updated =
      (await this.model
        .findOneAndUpdate({ _id: conversation._id }, update, { returnDocument: 'after' })
        .exec()) ?? conversation;

    await this.emitUpdated(updated);

    return updated;
  }

  async emitUpdated(conversation: WaConversationDocument): Promise<void> {
    await this.events.emitAsync(WA_CONVERSATION_UPDATED, {
      workspaceId: conversation.workspaceId,
      conversationId: conversation._id,
      status: conversation.status,
      assigneeId: conversation.assigneeId,
      unreadCount: conversation.unreadCount,
      priority: conversation.priority,
      mode: conversation.mode,
      lastMessageAt: conversation.lastMessageAt,
      lastInboundAt: conversation.lastInboundAt,
      botPausedUntil: conversation.botPausedUntil,
      closedAt: conversation.closedAt,
    } satisfies WaConversationUpdatedEvent);
  }

  /**
   * Inbox entry for whoever answers the conversation. É também o único lugar por
   * onde passa toda transferência (a da tela e a da regra do bot), então o
   * evento de domínio da atribuição sai daqui.
   */
  async notifyAssignee(
    conversation: WaConversationDocument,
    assigneeId: Types.ObjectId,
    actorId: Types.ObjectId | null,
  ): Promise<void> {
    await this.events.emitAsync(WA_CONVERSATION_ASSIGNED, {
      workspaceId: conversation.workspaceId,
      conversationId: conversation._id,
      contactId: conversation.contactId,
      assigneeId,
      actorId,
    } satisfies WaConversationAssignedEvent);

    await this.deliver(conversation, [assigneeId], actorId, 'whatsappAssigned', 'atribuída a você');
  }

  /**
   * Conversa devolvida para a fila pelo bot: ninguém ficou com ela, então o
   * evento sai daqui para a equipe toda ser avisada.
   */
  async notifyHandoff(conversation: WaConversationDocument): Promise<void> {
    await this.events.emitAsync(WA_CONVERSATION_HANDOFF, {
      workspaceId: conversation.workspaceId,
      conversationId: conversation._id,
      contactId: conversation.contactId,
    } satisfies WaConversationHandoffEvent);
  }

  /** New conversation in the queue: everyone who triages it is told. */
  async notifyNewConversation(conversation: WaConversationDocument, preview = ''): Promise<void> {
    const userIds = await this.access.userIdsAtLeast(conversation.workspaceId, 'supervisor');

    await this.deliver(
      conversation,
      userIds,
      null,
      'whatsappMessage',
      preview || 'nova conversa na fila',
    );
  }

  /** Inbound message on a conversation that already has an owner. */
  async notifyInbound(conversation: WaConversationDocument, preview: string): Promise<void> {
    if (!conversation.assigneeId) {
      return;
    }

    await this.deliver(
      conversation,
      [conversation.assigneeId],
      null,
      'whatsappMessage',
      preview || 'nova mensagem',
    );
  }

  private async deliver(
    conversation: WaConversationDocument,
    userIds: Types.ObjectId[],
    actorId: Types.ObjectId | null,
    type: 'whatsappAssigned' | 'whatsappMessage',
    preview: string,
  ): Promise<void> {
    if (userIds.length === 0) {
      return;
    }

    try {
      const contactName = await this.contactName(conversation);

      await this.notifications.deliver({
        workspaceId: conversation.workspaceId,
        type,
        entityType: 'whatsappConversation',
        entityId: conversation._id,
        actorId,
        recipients: userIds.map((userId) => ({ userId, bucket: 'primary' as const })),
        data: { conversationId: String(conversation._id), contactName, preview },
        mail: waMail(type, contactName, preview),
      });
    } catch (error) {
      this.logger.warn(
        `Não foi possível notificar a conversa ${String(conversation._id)}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /** Nome do contato do outro lado: o aviso cita quem mandou, não o sistema. */
  private async contactName(conversation: WaConversationDocument): Promise<string> {
    const contact = await this.contacts.byId(conversation.workspaceId, conversation.contactId);

    return contact ? contact.name || contact.profileName || contact.waId : 'Contato';
  }

  /** Part of the filter that hides what the level cannot reach. */
  private scopeOf(ctx: PermissionContext, level: WaAccessLevel): Record<string, unknown> {
    if (hasWaLevelAtLeast(level, 'supervisor')) {
      return {};
    }

    return { $and: [{ $or: [{ assigneeId: ctx.userId }, { assigneeId: null }] }] };
  }

  private filterOf(ctx: PermissionContext, filter: string): Record<string, unknown> {
    if (filter === 'all') {
      return {};
    }

    if (filter === 'closed') {
      return { status: 'closed' };
    }

    if (filter === 'unread') {
      return { status: { $ne: 'closed' }, unreadCount: { $gt: 0 } };
    }

    if (filter === 'waiting') {
      return { status: 'waiting' };
    }

    if (filter === 'mine') {
      return { status: { $ne: 'closed' }, assigneeId: ctx.userId };
    }

    if (filter === 'priority') {
      return { status: { $ne: 'closed' }, priority: { $ne: 'normal' } };
    }

    return { status: { $ne: 'closed' } };
  }

  /**
   * Search by name, number or message text. The contacts and the messages are
   * resolved first so the conversation query stays a single filter.
   */
  private async searchOf(
    ctx: PermissionContext,
    term: string | undefined,
  ): Promise<Record<string, unknown>> {
    const cleaned = (term ?? '').trim();

    if (cleaned.length === 0) {
      return {};
    }

    const matches = await this.messages
      .find({ workspaceId: ctx.workspaceId, body: new RegExp(escapeRegex(cleaned), 'i') })
      .select('conversationId')
      .limit(MAX_WA_SCAN)
      .exec();
    const contactIds = await this.contacts.idsMatching(ctx.workspaceId, cleaned);

    return {
      $or: [
        { contactId: { $in: contactIds } },
        { _id: { $in: matches.map((message) => message.conversationId) } },
      ],
    };
  }

  private async requireMember(ctx: PermissionContext, userId: Types.ObjectId): Promise<void> {
    const member = await this.members
      .findOne({ workspaceId: ctx.workspaceId, userId, status: 'active' })
      .exec();

    if (!member) {
      throw new BadRequestException({
        code: 'INVALID_ASSIGNEE',
        message: 'Responsável não é membro ativo do workspace.',
      });
    }
  }
}

/**
 * Filter that continues the page after the cursor of `{ at, id }`: either an
 * older last message, or the same date with a smaller id.
 */
function afterCursor(cursor: string): Record<string, unknown> {
  const payload = decodeCursor(cursor);
  const id = typeof payload.id === 'string' ? payload.id : '';
  const at = typeof payload.at === 'string' && payload.at !== '' ? new Date(payload.at) : null;

  if (!Types.ObjectId.isValid(id) || (at !== null && Number.isNaN(at.getTime()))) {
    throw new BadRequestException({ code: 'INVALID_CURSOR', message: 'Cursor inválido.' });
  }

  const objectId = new Types.ObjectId(id);

  if (at === null) {
    return { lastMessageAt: null, _id: { $lt: objectId } };
  }

  return {
    $and: [
      { $or: [{ lastMessageAt: { $lt: at } }, { lastMessageAt: at, _id: { $lt: objectId } }] },
    ],
  };
}

/** O aviso do WhatsApp começa por quem mandou; o corpo leva a prévia. */
function waMail(
  type: 'whatsappAssigned' | 'whatsappMessage',
  contactName: string,
  preview: string,
): { subject: string; text: string } {
  const subject =
    type === 'whatsappAssigned'
      ? `Conversa de ${contactName} atribuída a você`
      : `Nova mensagem de ${contactName} no WhatsApp`;

  return { subject, text: preview };
}
