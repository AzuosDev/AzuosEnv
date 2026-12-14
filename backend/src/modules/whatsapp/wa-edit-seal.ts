import { createDecipheriv, hkdfSync } from 'node:crypto';

import type { WaSealedEdit } from './whatsapp-payload';

/**
 * Edição cifrada do WhatsApp (`secretEncryptedMessage`).
 *
 * Desde 2025 o aplicativo não manda mais o texto da edição em claro: ele vai
 * cifrado com uma chave derivada do `messageSecret` da mensagem **original**,
 * que chegou junto com ela no webhook. O Baileys — motor da Evolution — ainda
 * não abre esse envelope, então quem abre somos nós, aqui.
 *
 * chave = HKDF-SHA256(messageSecret, sem sal,
 *                     id da original ‖ jid de quem mandou ‖ jid de quem editou ‖ "Message Edit")
 * texto = AES-256-GCM(chave, encIv, encPayload), sem dados associados.
 */
const USE_CASE = 'Message Edit';

/** Tamanhos que o protocolo fixa; fora deles o envelope não é desta família. */
const SECRET_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** Campos do protobuf que o texto novo atravessa. */
const MESSAGE_PROTOCOL = 12;
const PROTOCOL_EDITED = 14;
const MESSAGE_CONVERSATION = 1;
const MESSAGE_EXTENDED_TEXT = 6;
const EXTENDED_TEXT_BODY = 1;

/** JID sem o sufixo do aparelho: `5588...:12@s.whatsapp.net` vira `5588...@s.whatsapp.net`. */
export function toPlainJid(jid: string): string {
  const [user = '', server = ''] = jid.split('@');

  return server.length > 0 ? `${user.split(':')[0]}@${server}` : user.split(':')[0];
}

/**
 * Texto novo da edição, ou string vazia quando o envelope não abre — segredo
 * ausente, chave de outro par de JIDs, formato diferente. Nunca lança: uma
 * edição que não abre vira só o carimbo "Editada".
 */
export function openSealedEdit(
  messageSecret: string,
  sealed: WaSealedEdit,
  targetId: string,
): string {
  try {
    const secret = Buffer.from(messageSecret, 'base64');
    const iv = Buffer.from(sealed.encIv, 'base64');
    const sealedBytes = Buffer.from(sealed.encPayload, 'base64');

    if (
      secret.length !== SECRET_BYTES ||
      iv.length !== IV_BYTES ||
      sealedBytes.length <= TAG_BYTES
    ) {
      return '';
    }

    const info = Buffer.concat([
      Buffer.from(targetId, 'utf8'),
      Buffer.from(toPlainJid(sealed.originalSenderJid), 'utf8'),
      Buffer.from(toPlainJid(sealed.editorJid), 'utf8'),
      Buffer.from(USE_CASE, 'utf8'),
    ]);
    const key = Buffer.from(hkdfSync('sha256', secret, Buffer.alloc(0), info, SECRET_BYTES));
    const decipher = createDecipheriv('aes-256-gcm', key, iv);

    decipher.setAuthTag(sealedBytes.subarray(sealedBytes.length - TAG_BYTES));

    const plain = Buffer.concat([
      decipher.update(sealedBytes.subarray(0, sealedBytes.length - TAG_BYTES)),
      decipher.final(),
    ]);

    return editedTextOf(plain);
  } catch {
    return '';
  }
}

/** O `Message` decifrado traz a edição dentro do `protocolMessage`. */
function editedTextOf(plain: Buffer): string {
  const edited = fieldOf(fieldOf(plain, MESSAGE_PROTOCOL), PROTOCOL_EDITED);

  if (!edited) {
    return '';
  }

  const text =
    fieldOf(edited, MESSAGE_CONVERSATION) ??
    fieldOf(fieldOf(edited, MESSAGE_EXTENDED_TEXT), EXTENDED_TEXT_BODY);

  // Legenda de mídia editada fica de fora de propósito: o número do campo
  // muda de um tipo de mídia para outro, e errar devolveria bytes, não texto.
  return text ? text.toString('utf8') : '';
}

/**
 * Campo de tamanho variável do protobuf, por número. Só o suficiente para
 * atravessar a mensagem decifrada: nada aqui depende do esquema inteiro.
 */
function fieldOf(buffer: Buffer | null, field: number): Buffer | null {
  if (!buffer) {
    return null;
  }

  let at = 0;

  while (at < buffer.length) {
    const tag = readVarint(buffer, at);

    if (!tag) {
      return null;
    }

    at = tag.at;

    const wire = tag.value & 7;

    if (wire === 2) {
      const size = readVarint(buffer, at);

      if (!size) {
        return null;
      }

      const end = size.at + size.value;

      if (end > buffer.length) {
        return null;
      }

      if (tag.value >>> 3 === field) {
        return buffer.subarray(size.at, end);
      }

      at = end;
      continue;
    }

    if (wire === 0) {
      const skipped = readVarint(buffer, at);

      if (!skipped) {
        return null;
      }

      at = skipped.at;
      continue;
    }

    if (wire === 5) {
      at += 4;
      continue;
    }

    if (wire === 1) {
      at += 8;
      continue;
    }

    // Grupos (3 e 4) não aparecem nestas mensagens.
    return null;
  }

  return null;
}

function readVarint(buffer: Buffer, from: number): { value: number; at: number } | null {
  let value = 0;
  let shift = 0;
  let at = from;

  while (at < buffer.length) {
    const byte = buffer[at] ?? 0;

    at += 1;
    value += (byte & 0x7f) * 2 ** shift;

    if ((byte & 0x80) === 0) {
      return { value, at };
    }

    shift += 7;

    if (shift > 49) {
      return null;
    }
  }

  return null;
}
