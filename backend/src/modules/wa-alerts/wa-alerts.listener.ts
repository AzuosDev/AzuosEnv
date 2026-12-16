import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { COMMENT_CREATED, CommentCreatedEvent } from '../collaboration/collaboration-events';
import { Comment } from '../collaboration/schemas/comment.schema';
import { List } from '../hierarchy/schemas/list.schema';
import { Task } from '../tasks/schemas/task.schema';
import {
  TASK_CREATED,
  TASK_UPDATED,
  TaskCreatedEvent,
  TaskUpdatedEvent,
} from '../tasks/task-events';
import { UsersService } from '../users/users.service';
import { WaContact } from '../whatsapp/schemas/wa-contact.schema';
import { WaMessage } from '../whatsapp/schemas/wa-message.schema';
import { WaConversation, WaConversationDocument } from '../whatsapp/schemas/wa-conversation.schema';
import { WhatsappAccessService } from '../whatsapp/whatsapp-access.service';
import { WhatsappBotSettingsService } from '../whatsapp/whatsapp-bot-settings.service';
import {
  WA_CONVERSATION_ASSIGNED,
  WA_CONVERSATION_HANDOFF,
  WA_INBOUND_RECEIVED,
  WaConversationAssignedEvent,
  WaConversationHandoffEvent,
  WaInboundReceivedEvent,
} from '../whatsapp/whatsapp-events';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { WaAlertInput, WaAlertsService } from './wa-alerts.service';
import {
  WaAlertReason,
  attendanceAlertText,
  mentionAlertText,
  taskAssignedAlertText,
} from './wa-alert-fields';
import { dueLabelOf } from './wa-digest';

/**
 * Traduz os eventos de domínio em linhas da caixa de saída dos avisos. Nada aqui
 * fala com a Evolution: uma falha de aviso nunca pode derrubar o webhook do
 * atendimento nem a requisição que mexeu na tarefa, então todo tratamento acaba
 * em log.
 */
@Injectable()
export class WaAlertsListener {
  private readonly logger = new Logger(WaAlertsListener.name);

  constructor(
    @InjectModel(Task.name) private readonly tasks: Model<Task>,
    @InjectModel(List.name) private readonly lists: Model<List>,
    @InjectModel(WaConversation.name) private readonly conversations: Model<WaConversation>,
    @InjectModel(WaContact.name) private readonly contacts: Model<WaContact>,
    @InjectModel(WaMessage.name) private readonly messages: Model<WaMessage>,
    @InjectModel(Comment.name) private readonly comments: Model<Comment>,
    private readonly alerts: WaAlertsService,
    private readonly access: WhatsappAccessService,
    private readonly botSettings: WhatsappBotSettingsService,
    private readonly users: UsersService,
    private readonly workspaces: WorkspacesService,
  ) {}

  /** Conversa nova e cliente esperando resposta. */
  @OnEvent(WA_INBOUND_RECEIVED)
  async onInbound(event: WaInboundReceivedEvent): Promise<void> {
    await this.guard(async () => {
      const conversation = await this.conversations.findById(event.conversationId).exec();

      if (!conversation) {
        return;
      }

      const settings = await this.botSettings.find(event.workspaceId);
      const alerts = await this.botSettings.teamAlerts(event.workspaceId);

      if (event.opened) {
        if (!alerts.newConversation) {
          return;
        }

        await this.attendance(conversation, 'newConversation', event.preview);

        return;
      }

      if (!alerts.awaitingReply) {
        return;
      }

      // Só vale quando a equipe é que deve responder: com o bot ativo e no turno
      // dele, quem responde é o bot e ninguém precisa ser acordado.
      const paused =
        conversation.botPausedUntil !== null && conversation.botPausedUntil.getTime() > Date.now();
      const botHandling = Boolean(settings?.enabled) && conversation.mode === 'bot' && !paused;

      if (botHandling || conversation.status === 'closed') {
        return;
      }

      if (await this.alerts.inCooldown(conversation._id, alerts.cooldownMinutes)) {
        return;
      }

      await this.attendance(conversation, 'awaitingReply', event.preview);
    });
  }

  /** Transferência: o aviso vai para quem recebeu a conversa. */
  @OnEvent(WA_CONVERSATION_ASSIGNED)
  async onAssigned(event: WaConversationAssignedEvent): Promise<void> {
    await this.guard(async () => {
      const alerts = await this.botSettings.teamAlerts(event.workspaceId);

      if (!alerts.transfer) {
        return;
      }

      const conversation = await this.conversations.findById(event.conversationId).exec();

      if (!conversation) {
        return;
      }

      await this.attendance(conversation, 'transfer', '', [event.assigneeId]);
    });
  }

  /**
   * Transferência sem dono: o bot largou a conversa na fila, então quem é
   * avisado é todo mundo que atende.
   */
  @OnEvent(WA_CONVERSATION_HANDOFF)
  async onHandoff(event: WaConversationHandoffEvent): Promise<void> {
    await this.guard(async () => {
      const alerts = await this.botSettings.teamAlerts(event.workspaceId);

      if (!alerts.transfer) {
        return;
      }

      const conversation = await this.conversations.findById(event.conversationId).exec();

      if (!conversation || conversation.assigneeId) {
        return;
      }

      await this.attendance(conversation, 'transfer', '');
    });
  }

  /**
   * Destinatários do atendimento: o atendente da conversa; sem dono, todo mundo
   * que alcança a Central.
   */
  private async attendance(
    conversation: WaConversationDocument,
    reason: WaAlertReason,
    preview: string,
    forced?: Types.ObjectId[],
  ): Promise<void> {
    const toQueue = reason === 'transfer' && !conversation.assigneeId;
    const recipients =
      forced ??
      (conversation.assigneeId
        ? [conversation.assigneeId]
        : await this.access.userIdsAtLeast(conversation.workspaceId, 'atendente'));

    if (recipients.length === 0) {
      return;
    }

    const contact = await this.contacts.findById(conversation.contactId).exec();
    const text = attendanceAlertText({
      reason,
      contactName: contact?.name || contact?.profileName || '',
      contactWaId: contact?.waId ?? '',
      preview: preview || (await this.lastInboundPreview(conversation)),
      conversationId: String(conversation._id),
      frontendUrl: this.alerts.frontendUrl(),
      toQueue,
    });

    await this.alerts.queueAlerts(
      recipients.map((userId) => ({
        workspaceId: conversation.workspaceId,
        userId,
        kind: reason,
        text,
        conversationId: conversation._id,
      })),
    );
  }

  /** Prévia de quando o evento não traz uma: a última mensagem do cliente. */
  private async lastInboundPreview(conversation: WaConversationDocument): Promise<string> {
    const last = await this.messages
      .findOne({ conversationId: conversation._id, direction: 'inbound' })
      .sort({ _id: -1 })
      .select('body')
      .exec();

    return last?.body ?? '';
  }

  @OnEvent(TASK_CREATED)
  async onTaskCreated(event: TaskCreatedEvent): Promise<void> {
    await this.guard(() => this.taskAssigned(event.taskId, event.workspaceId, event.actorId, null));
  }

  @OnEvent(TASK_UPDATED)
  async onTaskUpdated(event: TaskUpdatedEvent): Promise<void> {
    const change = event.changes.assigneeIds;

    if (!change || !Array.isArray(change.to)) {
      return;
    }

    const before = new Set((Array.isArray(change.from) ? change.from : []).map(String));
    const added = change.to.filter((id): id is string => typeof id === 'string' && !before.has(id));

    if (added.length === 0) {
      return;
    }

    await this.guard(() =>
      this.taskAssigned(
        event.taskId,
        event.workspaceId,
        event.actorId,
        added.map((id) => new Types.ObjectId(id)),
      ),
    );
  }

  /**
   * Tarefa que ganhou responsável. Quem se atribuiu sozinho não recebe aviso:
   * a pessoa acabou de fazer isso na tela.
   */
  private async taskAssigned(
    taskId: Types.ObjectId,
    workspaceId: Types.ObjectId,
    actorId: Types.ObjectId | null,
    only: Types.ObjectId[] | null,
  ): Promise<void> {
    const task = await this.tasks.findById(taskId).exec();

    if (!task) {
      return;
    }

    const recipients = (only ?? task.assigneeIds).filter(
      (userId) => String(userId) !== String(actorId ?? ''),
    );

    if (recipients.length === 0) {
      return;
    }

    const [list, zone] = await Promise.all([
      this.lists.findById(task.listId).select('name').exec(),
      this.workspaces.timezoneOf(workspaceId),
    ]);
    const text = taskAssignedAlertText({
      customId: task.customId,
      name: task.name,
      listName: list?.name ?? 'Sem lista',
      dueLabel: dueLabelOf(task, zone),
      frontendUrl: this.alerts.frontendUrl(),
    });

    await this.alerts.queueAlerts(
      recipients.map((userId) => ({ workspaceId, userId, kind: 'taskAssigned' as const, text })),
    );
  }

  /** Menção em comentário de tarefa. */
  @OnEvent(COMMENT_CREATED)
  async onCommentCreated(event: CommentCreatedEvent): Promise<void> {
    if (!event.taskId || event.mentions.length === 0) {
      return;
    }

    await this.guard(async () => {
      const task = await this.tasks.findById(event.taskId).exec();

      if (!task) {
        return;
      }

      const recipients = event.mentions.filter(
        (userId) => String(userId) !== String(event.actorId),
      );

      if (recipients.length === 0) {
        return;
      }

      const [names, comment] = await Promise.all([
        this.users.namesByIds([event.actorId]),
        this.comments.findById(event.commentId).select('bodyText').exec(),
      ]);
      const text = mentionAlertText({
        authorName: names.get(String(event.actorId)) ?? 'Alguém',
        customId: task.customId,
        name: task.name,
        excerpt: comment?.bodyText ?? '',
        frontendUrl: this.alerts.frontendUrl(),
      });

      await this.alerts.queueAlerts(
        recipients.map((userId): WaAlertInput => ({
          workspaceId: event.workspaceId,
          userId,
          kind: 'mention',
          text,
        })),
      );
    });
  }

  /** Aviso nunca derruba quem emitiu o evento. */
  private async guard(run: () => Promise<void>): Promise<void> {
    try {
      await run();
    } catch (error) {
      this.logger.warn(
        `Não foi possível preparar o aviso por WhatsApp: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
