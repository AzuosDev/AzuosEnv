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
