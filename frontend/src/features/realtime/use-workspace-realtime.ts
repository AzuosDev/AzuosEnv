import { useQueryClient } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { useCallback, useEffect, useRef } from 'react';
import { queryKeys } from '@/api/keys';
import { getAccessToken } from '@/api/token-store';
import { toast } from '@/components/ui/toast';
import { useChatActivity } from '@/features/chat/hooks/use-chat-activity';
import { useDesktopNotice } from '@/features/inbox/hooks/use-desktop-notice';
import { notificationNotice } from '@/features/inbox/notification-model';
import { membersQuery } from '@/features/settings/api';
import type { Notification, WorkspaceMemberItem } from '@/api/types';
import { useRealtime, useRealtimeRoom, useSocketEvent } from './realtime';
import { useSincronizacao } from './use-sincronizacao';

/**
 * Consultas que o tempo real manteria em dia. Só elas são rebuscadas pela
 * reserva, e só as que estão na tela: o resto espera o staleTime normal.
 */
export function isRealtimeBackedKey(key: readonly unknown[], wsId: string): boolean {
  if (key[0] !== 'workspaces' || key[1] !== wsId) {
    return false;
  }

  // A Central do WhatsApp entra pela lista e pela conversa aberta: sem ela
  // aqui, tempo real fora do ar deixava a conversa parada até alguém recarregar
  // a página na mão.
  if (key[2] === 'whatsapp') {
    return key[3] === 'conversations';
  }

  return (
    key[2] === 'chat-activity' ||
    key[2] === 'inbox' ||
    key[2] === 'channels' ||
    key[2] === 'messages' ||
    key[2] === 'tasks'
  );
}

/** Payload dos eventos de tarefa do gateway. */
interface TaskEvent {
  workspaceId: string;
  taskId: string;
  customId: string;
  listId: string;
  actorId: string;
}

/** Payload dos eventos de comentário do gateway. */
interface CommentEvent {
  workspaceId: string;
  commentId: string;
  taskId: string | null;
  actorId: string;
}

/** O que `notification.new` manda na sala do usuário. */
interface NotificationEvent {
  id: string;
  workspaceId: string;
  type: Notification['type'];
  bucket: Notification['bucket'];
  entityType: Notification['entityType'];
  entityId: string;
  actorId: string | null;
  data: unknown;
}

export interface WorkspaceRealtimeOptions {
  wsId: string;
  currentUserId: string | undefined;
}

/**
 * Tempo real do workspace inteiro, montado uma vez no layout de /w/:wsId:
 * escrita de tarefa ou comentário de outra pessoa invalida as consultas de
 * tarefa, `notification.new` avisa com toast e refaz os contadores, e a volta da
 * conexão rebusca o que está aberto na tela.
 */
export function useWorkspaceRealtime({ wsId, currentUserId }: WorkspaceRealtimeOptions): void {
  const queryClient = useQueryClient();
  const notice = useDesktopNotice(wsId);
  const { connected } = useRealtime();
  const wasConnected = useRef(connected);
  const location = useLocation();
  const openChannelId = (location.search as { canal?: string }).canal;

  // Sala do workspace: tarefa, doc, quadro e o resumo de canal aberto passam
  // por ela, em qualquer tela do app.
  useRealtimeRoom('ws', wsId);

  // Mensagem de conversa fechada: não lidas, badge e toast clicável.
  useChatActivity({ wsId, currentUserId, openChannelId });

  const mine = useCallback(
    (actorId: string | null) => Boolean(currentUserId) && actorId === currentUserId,
    [currentUserId],
  );

  /** Toda consulta de tarefa do workspace: views, Minhas tarefas e a árvore. */
  const refreshTasks = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['workspaces', wsId, 'tasks'] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.myTasks(wsId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.tree(wsId) });
  }, [queryClient, wsId]);

  const refreshInbox = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['workspaces', wsId, 'inbox'] });
  }, [queryClient, wsId]);

  /** Não lidas do chat: a mensagem só chega na sala do canal, mas a menção e a DM viram notificação. */
  const refreshChat = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.chatActivity(wsId) });
  }, [queryClient, wsId]);

  const onTask = useCallback(
    (event: TaskEvent) => {
      if (event.workspaceId === wsId && !mine(event.actorId)) {
        refreshTasks();
      }
    },
    [mine, refreshTasks, wsId],
  );

  useSocketEvent<TaskEvent>('task.created', onTask);
  useSocketEvent<TaskEvent>('task.updated', onTask);
  useSocketEvent<TaskEvent>('task.moved', onTask);
  useSocketEvent<TaskEvent>('task.deleted', onTask);

  useSocketEvent<CommentEvent>('comment.created', (event) => {
    if (event.workspaceId === wsId && !mine(event.actorId)) {
      refreshTasks();
    }
  });

  useSocketEvent<CommentEvent>('comment.updated', (event) => {
    if (event.workspaceId === wsId && !mine(event.actorId)) {
      void queryClient.invalidateQueries({ queryKey: ['workspaces', wsId, 'assigned-comments'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.replies(wsId) });
    }
  });

  useSocketEvent<NotificationEvent>('notification.new', (event) => {
    if (event.workspaceId !== wsId) {
      return;
    }

    refreshInbox();
    refreshChat();
    void queryClient.invalidateQueries({ queryKey: queryKeys.inboxCounts(wsId) });

    // Selo de não lidas do WhatsApp no rail, que vive fora da Central.
    if (event.type === 'whatsappMessage' || event.type === 'whatsappAssigned') {
      void queryClient.invalidateQueries({ queryKey: queryKeys.waMyAccess(wsId) });
    }

    // Nome de quem agiu sai do cache dos membros; sem ele a frase usa "Alguém".
    const members = queryClient.getQueryData<WorkspaceMemberItem[]>(membersQuery(wsId).queryKey);
    const actor = members?.find((member) => member.userId.id === event.actorId)?.userId.name;
    const { title, body } = notificationNotice(
      { type: event.type, actorId: event.actorId, data: event.data } as Notification,
      actor ?? null,
    );

    toast.message(title, { description: body === '' ? undefined : body });
    // Mesma etiqueta do push do servidor: um aviso só, mesmo se os dois saírem.
    notice({ title, body, tag: `${event.type}:${event.entityId}` });
  });

  // A conexão voltou: o que está na tela pode ter perdido evento no meio.
  useEffect(() => {
    if (connected && !wasConnected.current) {
      refreshTasks();
      refreshInbox();
      refreshChat();
      void queryClient.invalidateQueries({ queryKey: queryKeys.inboxCounts(wsId) });
    }

    wasConnected.current = connected;
  }, [connected, queryClient, refreshChat, refreshInbox, refreshTasks, wsId]);

  /** Rebusca só o que o tempo real manteria em dia, e só o que está na tela. */
  const sync = useCallback(async () => {
    // Sem token em memória a busca só geraria 401 e levaria ao login.
    if (!getAccessToken()) {
      return;
    }

    await queryClient.refetchQueries({
      type: 'active',
      predicate: (query) => isRealtimeBackedKey(query.queryKey, wsId),
    });
  }, [queryClient, wsId]);

  // Reserva: só roda com sessão e com o tempo real fora do ar.
  useSincronizacao({ realtime: connected, enabled: Boolean(currentUserId), sync });
}
