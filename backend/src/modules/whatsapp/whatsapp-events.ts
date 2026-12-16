import { Types } from 'mongoose';
import {
  WaConnectionStatus,
  WaConversationMode,
  WaConversationStatus,
  WaDirection,
  WaMessageStatus,
  WaMessageType,
  WaPriority,
  WaProvider,
} from './whatsapp-fields';

export const WA_MESSAGE_CREATED = 'whatsapp.message.created';
export const WA_MESSAGE_STATUS = 'whatsapp.message.status';
export const WA_MESSAGE_UPDATED = 'whatsapp.message.updated';
export const WA_CONVERSATION_UPDATED = 'whatsapp.conversation.updated';
export const WA_CONNECTION_STATE = 'whatsapp.connection.state';
export const WA_INBOUND_RECEIVED = 'whatsapp.inbound.received';
export const WA_CONVERSATION_ASSIGNED = 'whatsapp.conversation.assigned';
export const WA_CONVERSATION_HANDOFF = 'whatsapp.conversation.handoff';

/**
 * Mensagem do cliente já gravada, com a conversa no estado em que o bot a
 * deixou. Sai uma vez por mensagem que entra e é o que diz à equipe que há algo
 * esperando: `opened` separa a conversa que acabou de nascer da que já existia.
 */
export interface WaInboundReceivedEvent {
  workspaceId: Types.ObjectId;
  conversationId: Types.ObjectId;
  messageId: Types.ObjectId;
  contactId: Types.ObjectId;
  preview: string;
  /** True quando foi esta mensagem que abriu a conversa. */
  opened: boolean;
}

/** Conversa que passou a ter dono: o atendente recebeu o atendimento. */
export interface WaConversationAssignedEvent {
  workspaceId: Types.ObjectId;
  conversationId: Types.ObjectId;
  contactId: Types.ObjectId;
  assigneeId: Types.ObjectId;
  /** Quem transferiu; null quando foi o bot. */
  actorId: Types.ObjectId | null;
}

/**
 * Conversa que o bot largou na fila: saiu do turno do bot sem ganhar dono. É a
 * outra metade da transferência, a que não tem um atendente para avisar.
 */
export interface WaConversationHandoffEvent {
  workspaceId: Types.ObjectId;
  conversationId: Types.ObjectId;
  contactId: Types.ObjectId;
}

export interface WaMessageCreatedEvent {
  workspaceId: Types.ObjectId;
  conversationId: Types.ObjectId;
  messageId: Types.ObjectId;
  direction: WaDirection;
  type: WaMessageType;
  preview: string;
  authorId: Types.ObjectId | null;
  /**
   * Mensagem inteira, como a API a devolve (sem a chave do storage). Vai no
   * evento para a tela poder mostrá-la na hora, sem outra ida ao servidor.
   */
  message: Record<string, unknown>;
}

/**
 * Mensagem que mudou depois de gravada: o cliente editou, apagou ou reagiu. A
 * Central troca a bolha que já está na tela, sem mensagem nova.
 */
export interface WaMessageUpdatedEvent {
  workspaceId: Types.ObjectId;
  conversationId: Types.ObjectId;
  messageId: Types.ObjectId;
  /** O que mudou, para a tela saber o que destacar. */
  kind: 'edit' | 'revoke' | 'reaction';
  preview: string;
  /** Mensagem inteira, como a API a devolve (sem a chave do storage). */
  message: Record<string, unknown>;
}

export interface WaMessageStatusEvent {
  workspaceId: Types.ObjectId;
  conversationId: Types.ObjectId;
  messageId: Types.ObjectId;
  status: WaMessageStatus;
  error: string | null;
}

export interface WaConversationUpdatedEvent {
  workspaceId: Types.ObjectId;
  conversationId: Types.ObjectId;
  status: WaConversationStatus;
  assigneeId: Types.ObjectId | null;
  unreadCount: number;
  /** O resto da linha da lista, para a Central atualizar sem recarregar. */
  priority: WaPriority;
  mode: WaConversationMode;
  lastMessageAt: Date | null;
  lastInboundAt: Date | null;
  botPausedUntil: Date | null;
  closedAt: Date | null;
}

/** Where the connection of the workspace stands, for the Central to follow. */
export interface WaConnectionStateEvent {
  workspaceId: Types.ObjectId;
  provider: WaProvider;
  status: WaConnectionStatus;
  displayPhone: string;
  verifiedName: string;
  /** True while there is a QR Code waiting to be read. */
  hasQrCode: boolean;
}
