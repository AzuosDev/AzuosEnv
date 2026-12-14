import { WaInstanceState, WaMessageStatus, WaMessageType } from './whatsapp-fields';
import { isIgnorableJid, waIdFromJid } from './whatsapp-jid';
import {
  WaInboundContact,
  WaInboundMessage,
  WaInboundStatus,
  WaMessageUpdate,
} from './whatsapp-payload';

/**
 * One delivery of the Evolution webhook, flattened into the same shapes the
 * Cloud API payload already produces. Everything here is pure.
 */
export interface WaEvolutionDelivery {
  /** Dot-cased name of the event, as Evolution sends it. */
  event: string;
  instanceName: string;
  contacts: WaInboundContact[];
  messages: WaInboundMessage[];
  statuses: WaInboundStatus[];
  /** Edição, exclusão pelo cliente e reação sobre mensagens já gravadas. */
  updates: WaMessageUpdate[];
  /** State of the instance, on a connection.update. */
  state: WaInstanceState | null;
  /** QR Code in base64, on a qrcode.updated. */
  qrCode: string | null;
  /** Why nothing came out of the delivery, when nothing did. */
  ignored: string | null;
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** `data` is one object on most events and an array on some of them. */
function asObjects(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.map(asObject).filter((one): one is Record<string, unknown> => one !== null);
  }

  const one = asObject(value);

  return one ? [one] : [];
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function asBoolean(value: unknown): boolean {
  return value === true || value === 'true';
}

/** Baileys sends the timestamp in seconds, as a number or as a string. */
function asDate(value: unknown): Date {
  const seconds = Number(asString(value) || value);

  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : new Date();
}

/** Base64 of the file, wherever this version of Evolution put it. */
function readBase64(raw: Record<string, unknown>, message: Record<string, unknown>): string | null {
  const found = asString(message.base64) || asString(raw.base64) || asString(raw.mediaBase64);

  // `webhook_base64` delivers the raw payload, but a data URI also shows up.
  return found.length > 0 ? found.replace(/^data:[^;]+;base64,/, '') : null;
}

/** Everything one delivery carries. */
export function readEvolutionDelivery(body: Record<string, unknown>): WaEvolutionDelivery {
  const event = asString(body.event).toLowerCase().replace(/_/g, '.');
  const instanceName = asString(body.instance) || asString(asObject(body.data)?.instance);
  const empty: WaEvolutionDelivery = {
    event,
    instanceName,
    contacts: [],
    messages: [],
    statuses: [],
    updates: [],
    state: null,
    qrCode: null,
    ignored: null,
  };

  if (event === 'messages.upsert' || event === 'send.message') {
    const entries = asObjects(body.data);
    const inbound: WaInboundMessage[] = [];
    const updates: WaMessageUpdate[] = [];

    for (const entry of entries) {
      const update = readUpdate(entry);

      if (update) {
        updates.push(update);
        continue;
      }

      // Edição, exclusão e reação nunca viram bolha, nem quando falta o alvo:
      // o protocolMessage que este módulo não trata também para aqui, em vez
      // de virar uma mensagem "não suportada" na conversa.
      if (touchesExisting(messageOf(entry))) {
        continue;
      }

      const message = readMessage(entry);

      if (message) {
        inbound.push(message);
      }
    }

    return {
      ...empty,
      contacts: contactsOf(entries),
      messages: inbound,
      updates,
      ignored: inbound.length === 0 && updates.length === 0 ? 'no-inbound-message' : null,
    };
  }

  if (event === 'messages.update') {
    const entries = asObjects(body.data);
    const statuses = entries.map(readStatus).filter((one): one is WaInboundStatus => one !== null);
    // A edição também chega por aqui: a Evolution repassa o update do Baileys
    // com o conteúdo novo e a chave da mensagem original.
    const updates = entries.map(readUpdate).filter((one): one is WaMessageUpdate => one !== null);

    return {
      ...empty,
      statuses,
      updates,
      ignored: statuses.length === 0 && updates.length === 0 ? 'no-status' : null,
    };
  }

  if (event === 'connection.update') {
    const state = readState(asObjects(body.data)[0] ?? {});

    return { ...empty, state, ignored: state === null ? 'unknown-state' : null };
  }

  if (event === 'qrcode.updated') {
    const qrCode = readQrCode(asObjects(body.data)[0] ?? {});

    return { ...empty, qrCode, ignored: qrCode === null ? 'no-qrcode' : null };
  }

  return { ...empty, ignored: `event-not-handled:${event || 'missing'}` };
}

function contactsOf(entries: Record<string, unknown>[]): WaInboundContact[] {
  const contacts = new Map<string, string>();

  for (const entry of entries) {
    const jid = asString(asObject(entry.key)?.remoteJid);

    if (isIgnorableJid(jid) || asBoolean(asObject(entry.key)?.fromMe)) {
      continue;
    }

    const waId = waIdFromJid(jid);

    if (waId.length > 0) {
      contacts.set(waId, asString(entry.pushName));
    }
  }

  return [...contacts].map(([waId, profileName]) => ({ waId, profileName }));
}

function readMessage(raw: Record<string, unknown>): WaInboundMessage | null {
  const key = asObject(raw.key) ?? {};
  const jid = asString(key.remoteJid);
  const waMessageId = asString(key.id);

  // Our own messages come back as an echo, groups and the status feed are not
  // attendance, and a delivery with no id could never be made idempotent.
  if (waMessageId.length === 0 || asBoolean(key.fromMe) || isIgnorableJid(jid)) {
    return null;
  }

  const from = waIdFromJid(jid);

  if (from.length === 0) {
    return null;
  }

  const message = messageOf(raw);

  return {
    waMessageId,
    from,
    sentAt: asDate(raw.messageTimestamp),
    replyTo: quotedIdOf(message),
    mediaBase64: readBase64(raw, message),
    // Guardado para abrir a edição cifrada que pode chegar depois.
    messageSecret: asBase64(asObject(message.messageContextInfo)?.messageSecret),
    ...contentOf(message),
  };
}

/**
 * Bytes do webhook em base64. A Evolution manda ora a string pronta, ora o
 * Buffer serializado em JSON (`{ type: 'Buffer', data: [...] }`).
 */
function asBase64(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }

  const bytes = Array.isArray(value) ? value : asObject(value)?.data;

  return Array.isArray(bytes) ? Buffer.from(bytes as number[]).toString('base64') : '';
}

/**
 * Conteúdo da entrada, no `messages.upsert` e no `messages.update`: neste a
 * Evolution repassa o update do Baileys, com a mensagem dentro de `update`.
 */
function messageOf(raw: Record<string, unknown>): Record<string, unknown> {
  return asObject(raw.message) ?? asObject(asObject(raw.update)?.message) ?? {};
}

/** `protocolMessage.type` da edição, por nome e pelo número do Baileys. */
const EDIT_TYPES = new Set(['MESSAGE_EDIT', '14']);

/** `protocolMessage.type` da exclusão para todos. */
const REVOKE_TYPES = new Set(['REVOKE', '0']);

/** O protocolMessage, solto ou embrulhado no editedMessage. */
function protocolOf(message: Record<string, unknown>): Record<string, unknown> | null {
  const direct = asObject(message.protocolMessage);

  if (direct) {
    return direct;
  }

  const edited = asObject(message.editedMessage);

  return edited ? asObject(asObject(edited.message)?.protocolMessage) : null;
}

/** Texto simples de um nó de mensagem do Baileys. */
function plainTextOf(node: Record<string, unknown> | null): string {
  if (!node) {
    return '';
  }

  return asString(node.conversation) || asString(asObject(node.extendedTextMessage)?.text);
}

/**
 * Texto novo da edição. O conteúdo aparece em `protocolMessage.editedMessage`,
 * nele dentro de `message`, ou direto no `editedMessage` da entrega — cada
 * versão da Evolution achata o update do Baileys de um jeito.
 */
function editedTextOf(
  message: Record<string, unknown>,
  protocol: Record<string, unknown> | null,
): string {
  const inProtocol = asObject(protocol?.editedMessage);
  const wrapper = asObject(message.editedMessage);

  return (
    plainTextOf(inProtocol) ||
    plainTextOf(asObject(inProtocol?.message)) ||
    plainTextOf(asObject(wrapper?.message)) ||
    plainTextOf(wrapper)
  );
}

/** Entrada que fala de outra mensagem e por isso nunca vira bolha. */
function touchesExisting(message: Record<string, unknown>): boolean {
  return (
    asObject(message.protocolMessage) !== null ||
    asObject(message.editedMessage) !== null ||
    asObject(message.reactionMessage) !== null ||
    asObject(message.secretEncryptedMessage) !== null
  );
}

/** `secretEncType` da edição, por nome e pelo número do protocolo. */
const SEALED_EDIT_TYPES = new Set(['MESSAGE_EDIT', '2']);

/**
 * Edição que chega cifrada: o envelope diz qual mensagem muda, mas o texto só
 * abre com o `messageSecret` da original — por isso ele sobe em `sealed` e
 * quem decifra é o serviço, que tem o banco à mão.
 */
function readSealedEdit(
  raw: Record<string, unknown>,
  key: Record<string, unknown>,
  from: string,
  at: Date,
): WaMessageUpdate | null {
  const sealed = asObject(messageOf(raw).secretEncryptedMessage);

  if (!sealed) {
    return null;
  }

  const type = asString(sealed.secretEncType) || String(sealed.secretEncType ?? '');

  if (type.length > 0 && !SEALED_EDIT_TYPES.has(type.toUpperCase())) {
    return null;
  }

  const targetKey = asObject(sealed.targetMessageKey) ?? {};
  const targetId = asString(targetKey.id);

  if (targetId.length === 0) {
    return null;
  }

  const encPayload = asBase64(sealed.encPayload);
  const encIv = asBase64(sealed.encIv);
  // Numa conversa de duas pessoas quem editou é quem mandou; a edição da nossa
  // própria mensagem não abre (o JID daqui não vem no envelope) e fica só com
  // o carimbo de editada.
  const editorJid = asString(key.participant) || asString(key.remoteJid);
  const originalSenderJid =
    asString(targetKey.participant) || asString(targetKey.remoteJid) || editorJid;
  const update: WaMessageUpdate = { kind: 'edit', targetId, body: '', from, at };

  return encPayload.length > 0 && encIv.length > 0 && editorJid.length > 0
    ? { ...update, sealed: { encPayload, encIv, originalSenderJid, editorJid } }
    : update;
}

/**
 * Mudança sobre uma mensagem que já existe: edição, exclusão pelo cliente ou
 * reação. Devolve null quando a entrada é uma mensagem comum ou um
 * protocolMessage que este módulo não trata.
 */
function readUpdate(raw: Record<string, unknown>): WaMessageUpdate | null {
  const key = asObject(raw.key) ?? {};

  if (isIgnorableJid(asString(key.remoteJid))) {
    return null;
  }

  const message = messageOf(raw);
  const at = asDate(raw.messageTimestamp);
  // `remoteJid` é o contato nos dois sentidos: a reação feita daqui (pelo
  // celular pareado) fica sem autor, para não substituir a dele.
  const from = asBoolean(key.fromMe) ? '' : waIdFromJid(asString(key.remoteJid));
  const sealed = readSealedEdit(raw, key, from, at);

  if (sealed) {
    return sealed;
  }

  const reaction = asObject(message.reactionMessage);

  if (reaction) {
    const targetId = asString(asObject(reaction.key)?.id);

    return targetId.length > 0
      ? { kind: 'reaction', targetId, body: asString(reaction.text), from, at }
      : null;
  }

  const protocol = protocolOf(message);
  const wrapped = asObject(message.editedMessage) !== null;

  if (!protocol && !wrapped) {
    return null;
  }

  // No `messages.update` a chave da entrega já é a da mensagem original.
  const targetId = asString(asObject(protocol?.key)?.id) || asString(raw.keyId) || asString(key.id);

  if (targetId.length === 0) {
    return null;
  }

  const type = asString(protocol?.type) || String(protocol?.type ?? '');

  if (REVOKE_TYPES.has(type.toUpperCase())) {
    return { kind: 'revoke', targetId, body: '', from, at };
  }

  if (!EDIT_TYPES.has(type.toUpperCase()) && !wrapped) {
    return null;
  }

  const body = editedTextOf(message, protocol);

  return body.length > 0 ? { kind: 'edit', targetId, body, from, at } : null;
}

/** waMessageId of the quoted message, wherever the context sits. */
function quotedIdOf(message: Record<string, unknown>): string | null {
  for (const value of Object.values(message)) {
    const stanzaId = asString(asObject(asObject(value)?.contextInfo)?.stanzaId);

    if (stanzaId.length > 0) {
      return stanzaId;
    }
  }

  return null;
}

type WaContent = Pick<
  WaInboundMessage,
  'type' | 'body' | 'mediaId' | 'mime' | 'caption' | 'filename' | 'payload'
>;

const EMPTY: Omit<WaContent, 'type' | 'body'> = {
  mediaId: null,
  mime: null,
  caption: '',
  filename: '',
  payload: null,
};

/** Media of Baileys, by the key that carries it. */
const MEDIA_KEYS: Record<string, WaMessageType> = {
  imageMessage: 'image',
  videoMessage: 'video',
  audioMessage: 'audio',
  documentMessage: 'document',
  stickerMessage: 'sticker',
};

/** Per-type part of the message: body, media and the structured extras. */
function contentOf(message: Record<string, unknown>): WaContent {
  const text =
    asString(message.conversation) ||
    asString(asObject(message.extendedTextMessage)?.text) ||
    asString(asObject(message.ephemeralMessage)?.message);

  if (text.length > 0) {
    return { ...EMPTY, type: 'text', body: text };
  }

  const document =
    asObject(message.documentMessage) ??
    asObject(asObject(message.documentWithCaptionMessage)?.message);

  if (document) {
    const caption = asString(document.caption);
    const filename = asString(document.fileName);

    return {
      type: 'document',
      body: caption || filename,
      // The id of the message is what fetches the file back from Evolution.
      mediaId: asString(document.fileSha256) || 'inline',
      mime: asString(document.mimetype) || null,
      caption,
      filename,
      payload: null,
    };
  }

  for (const [key, type] of Object.entries(MEDIA_KEYS)) {
    const media = asObject(message[key]);

    if (!media) {
      continue;
    }

    const caption = asString(media.caption);

    return {
      ...EMPTY,
      type,
      body: caption,
      mediaId: 'inline',
      mime: asString(media.mimetype) || null,
      caption,
    };
  }

  const location = asObject(message.locationMessage);

  if (location) {
    const name = asString(location.name);
    const address = asString(location.address);

    return {
      ...EMPTY,
      type: 'location',
      body: name || address,
      payload: {
        latitude: Number(location.degreesLatitude ?? 0),
        longitude: Number(location.degreesLongitude ?? 0),
        name,
        address,
      },
    };
  }

  const contacts = asObject(message.contactsArrayMessage);
  const contact = asObject(message.contactMessage);

  if (contacts || contact) {
    const names = contacts
      ? (Array.isArray(contacts.contacts) ? contacts.contacts : [])
          .map((one) => asString(asObject(one)?.displayName))
          .filter((name) => name.length > 0)
      : [asString(contact?.displayName)].filter((name) => name.length > 0);

    return {
      ...EMPTY,
      type: 'contacts',
      body: names.join(', '),
      payload: { contacts: names.map((name) => ({ name, phones: [] })) },
    };
  }

  const buttons = asObject(message.buttonsResponseMessage);

  if (buttons) {
    const title = asString(buttons.selectedDisplayText);

    return {
      ...EMPTY,
      type: 'interactive',
      body: title,
      payload: { kind: 'button_reply', id: asString(buttons.selectedButtonId), title },
    };
  }

  const list = asObject(message.listResponseMessage);

  if (list) {
    const title = asString(list.title);

    return {
      ...EMPTY,
      type: 'interactive',
      body: title,
      payload: {
        kind: 'list_reply',
        id: asString(asObject(list.singleSelectReply)?.selectedRowId),
        title,
        description: asString(list.description),
      },
    };
  }

  return { ...EMPTY, type: 'unsupported', body: '', payload: { keys: Object.keys(message) } };
}

/** Acknowledgement of Baileys, in the words of this module. */
const STATUS_BY_ACK: Record<string, WaMessageStatus> = {
  PENDING: 'pending',
  SERVER_ACK: 'sent',
  DELIVERY_ACK: 'delivered',
  READ: 'read',
  PLAYED: 'read',
  ERROR: 'failed',
};

/**
 * O mesmo recibo como número, na ordem do `WAMessageStatus` do Baileys: é assim
 * que ele chega quando o servidor repassa o update cru em vez do nome do ack.
 */
const STATUS_BY_ACK_NUMBER: WaMessageStatus[] = [
  'failed',
  'pending',
  'sent',
  'delivered',
  'read',
  'read',
];

/** Recibo em qualquer das formas que a Evolution usa: nome ou número. */
function readAck(value: unknown): WaMessageStatus | null {
  if (typeof value === 'number' || /^[0-9]+$/.test(asString(value))) {
    return STATUS_BY_ACK_NUMBER[Number(value)] ?? null;
  }

  return STATUS_BY_ACK[asString(value).toUpperCase()] ?? null;
}

function readStatus(raw: Record<string, unknown>): WaInboundStatus | null {
  const key = asObject(raw.key) ?? {};
  // `update` é o update do Baileys repassado cru; `status` e `ack` soltos são a
  // entrega já achatada pela Evolution. Qualquer uma delas vale.
  const update = asObject(raw.update) ?? {};
  const waMessageId = asString(raw.keyId) || asString(key.id);
  const status =
    readAck(raw.status) ?? readAck(raw.ack) ?? readAck(update.status) ?? readAck(update.ack);

  if (waMessageId.length === 0 || status === null) {
    return null;
  }

  return {
    waMessageId,
    status,
    at: new Date(),
    error:
      status === 'failed'
        ? {
            code: 'EVOLUTION_ERROR',
            title: 'Falha no envio',
            message: 'O WhatsApp recusou a mensagem.',
          }
        : null,
  };
}

function readState(data: Record<string, unknown>): WaInstanceState | null {
  const state = asString(data.state) || asString(data.connection);

  return state === 'open' || state === 'connecting' || state === 'close' ? state : null;
}

function readQrCode(data: Record<string, unknown>): string | null {
  const base64 =
    asString(asObject(data.qrcode)?.base64) || asString(data.base64) || asString(data.qrcode);

  return base64.length > 0 ? base64 : null;
}
