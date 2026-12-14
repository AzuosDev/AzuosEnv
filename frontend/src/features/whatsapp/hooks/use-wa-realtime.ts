import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { queryKeys } from '@/api/keys';
import { toast } from '@/components/ui/toast';
import type {
  WaConversationItem,
  WaConversationMode,
  WaConversationPriority,
  WaConversationStatus,
  WaMessage,
  WaMessageStatus,
} from '@/api/types';
import { useRealtimeRoom, useSocket, useSocketEvent } from '@/features/realtime/realtime';
import { patchWaConversation, patchWaMessage, patchWaMessageStatus, putWaMessage } from '../cache';

/** `message.new` da sala whatsapp:{wsId}; o chat usa o mesmo nome de evento. */
interface WaMessageEvent {
  workspaceId: string;
  conversationId: string;
  messageId: string;
  direction: 'inbound' | 'outbound';
  type: string;
  preview: string;
  authorId: string | null;
  /** Mensagem inteira: entra no cache sem outra chamada à API. */
  message?: WaMessage;
}

/** Mensagem que mudou depois de gravada: editada, apagada ou com reação. */
interface WaMessageUpdatedEvent {
  workspaceId: string;
  conversationId: string;
  messageId: string;
  kind: 'edit' | 'revoke' | 'reaction';
  preview: string;
  message?: WaMessage;
}

interface WaStatusEvent {
  workspaceId: string;
  conversationId: string;
  messageId: string;
  status: string;
}

interface WaConversationEvent {
  workspaceId: string;
  conversationId: string;
  status: WaConversationStatus;
  assigneeId: string | null;
  unreadCount: number;
  priority?: WaConversationPriority;
  mode?: WaConversationMode;
  lastMessageAt?: string | null;
  lastInboundAt?: string | null;
  botPausedUntil?: string | null;
  closedAt?: string | null;
}

/** Onde a conexão do workspace está; a aba Conexão vive disso. */
interface WaConnectionEvent {
  workspaceId: string;
  provider: string;
  status: string;
  displayPhone: string;
  verifiedName: string;
  hasQrCode: boolean;
}

export interface WaRealtimeOptions {
  /** Conversa aberta agora: a mensagem dela não vira aviso. */
  openConversationId: string | null;
  /** Para saber se a conversa é de quem está olhando. */
  currentUserId: string | undefined;
}

/** Campos da linha da lista que o evento da conversa traz prontos. */
function conversationPatch(event: WaConversationEvent): Partial<WaConversationItem> {
  const patch: Record<string, unknown> = {
    status: event.status,
    assigneeId: event.assigneeId,
    unreadCount: event.unreadCount,
  };

  if (event.priority) {
    patch.priority = event.priority;
  }

  if (event.mode) {
    patch.mode = event.mode;
  }

  for (const field of ['lastMessageAt', 'lastInboundAt', 'botPausedUntil', 'closedAt'] as const) {
    if (event[field] !== undefined) {
      patch[field] = event[field];
    }
  }

  return patch as Partial<WaConversationItem>;
}

/**
 * Mantém a Central em dia pelo socket: entra na sala do workspace, aplica cada
 * evento direto no cache e avisa com toast a mensagem nova que chega em outra
 * conversa. Só o que o evento não sabe montar (conversa que ainda não está em
 * cache) faz a lista ir ao servidor.
 */
export function useWaRealtime(wsId: string, options: WaRealtimeOptions): void {
  const queryClient = useQueryClient();
  const { connected } = useSocket();
  const open = options.openConversationId;

  useRealtimeRoom('whatsapp', wsId, wsId);

  const refreshList = useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: ['workspaces', wsId, 'whatsapp', 'conversations', 'list'],
    });
  }, [queryClient, wsId]);

  useSocketEvent<WaMessageEvent>('message.new', (event) => {
    // O chat emite `message.new` com outro formato na sala do canal.
    if (event.workspaceId !== wsId || typeof event.conversationId !== 'string') {
      return;
    }

    if (event.message) {
      putWaMessage(queryClient, wsId, event.conversationId, event.message);
    } else {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.waMessages(wsId, event.conversationId),
      });
    }

    const patch: Partial<WaConversationItem> = {
      ...(event.message ? { lastMessage: event.message, lastMessageAt: event.message.sentAt } : {}),
    };
    // A conversa sobe na lista; a que não está em cache ainda é nova e só o
    // servidor monta a linha dela (contato, prévia, não lidos).
    const known = patchWaConversation(queryClient, wsId, event.conversationId, patch, {
      onTop: true,
    });

    if (!known) {
      refreshList();
    }

    if (event.direction === 'inbound') {
      // Selo de não lidas do rail; na Central o número também sobe sozinho.
      void queryClient.invalidateQueries({ queryKey: queryKeys.waMyAccess(wsId) });
    }

    if (event.direction === 'inbound' && event.conversationId !== open) {
      toast.info(`WhatsApp: ${event.preview || 'nova mensagem'}`);
    }
  });

  useSocketEvent<WaMessageUpdatedEvent>('message.updated', (event) => {
    // O chat emite `message.updated` com outro formato na sala do canal.
    if (event.workspaceId !== wsId || typeof event.conversationId !== 'string') {
      return;
    }

    if (event.message) {
      patchWaMessage(queryClient, wsId, event.conversationId, event.message);

      return;
    }

    void queryClient.invalidateQueries({
      queryKey: queryKeys.waMessages(wsId, event.conversationId),
    });
  });

  useSocketEvent<WaStatusEvent>('message.status', (event) => {
    if (event.workspaceId !== wsId || typeof event.conversationId !== 'string') {
      return;
    }

    patchWaMessageStatus(
      queryClient,
      wsId,
      event.conversationId,
      event.messageId,
      event.status as WaMessageStatus,
    );
  });

  useSocketEvent<WaConversationEvent>('conversation.updated', (event) => {
    if (event.workspaceId !== wsId) {
      return;
    }

    const known = patchWaConversation(
      queryClient,
      wsId,
      event.conversationId,
      conversationPatch(event),
    );

    if (!known) {
      refreshList();
    }
  });

  useSocketEvent<WaConnectionEvent>('connection.state', (event) => {
    if (event.workspaceId !== wsId) {
      return;
    }

    // O QR Code troca a cada poucos segundos: é o socket que faz a imagem da
    // aba Conexão acompanhar, sem ninguém recarregar a tela.
    // A chave do QR Code mora embaixo da da conexão, então uma invalidação só
    // refaz as duas.
    void queryClient.invalidateQueries({ queryKey: queryKeys.waConnection(wsId) });
  });

  // A conexão voltou: a lista pode ter perdido mensagem no meio.
  const wasConnected = useRef(connected);

  useEffect(() => {
    if (connected && !wasConnected.current) {
      refreshList();

      if (open) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.waMessages(wsId, open) });
      }
    }

    wasConnected.current = connected;
  }, [connected, open, queryClient, refreshList, wsId]);
}
