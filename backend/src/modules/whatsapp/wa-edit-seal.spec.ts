import { createCipheriv, hkdfSync, randomBytes } from 'node:crypto';

import { openSealedEdit, toPlainJid } from './wa-edit-seal';

/* Montagem do protobuf, só o caminho que a edição usa ------------------- */

function varint(value: number): Buffer {
  const bytes: number[] = [];
  let rest = value;

  do {
    const byte = rest & 0x7f;

    rest >>>= 7;
    bytes.push(rest > 0 ? byte | 0x80 : byte);
  } while (rest > 0);

  return Buffer.from(bytes);
}

function lengthField(field: number, content: Buffer): Buffer {
  return Buffer.concat([varint((field << 3) | 2), varint(content.length), content]);
}

function numberField(field: number, value: number): Buffer {
  return Buffer.concat([varint(field << 3), varint(value)]);
}

/** `Message{ protocolMessage{ type: MESSAGE_EDIT, editedMessage{ ... } } }`. */
function editProto(edited: Buffer): Buffer {
  return lengthField(12, Buffer.concat([numberField(2, 14), lengthField(14, edited)]));
}

function conversation(text: string): Buffer {
  return lengthField(1, Buffer.from(text, 'utf8'));
}

function extendedText(text: string): Buffer {
  return lengthField(6, lengthField(1, Buffer.from(text, 'utf8')));
}

/* Cifragem igual à do WhatsApp ------------------------------------------ */

const SENDER = '5588967841100@s.whatsapp.net';

function seal(
  secret: Buffer,
  plain: Buffer,
  options: { targetId: string; sender?: string; editor?: string } = { targetId: 'ORIGINAL1' },
): { encPayload: string; encIv: string; originalSenderJid: string; editorJid: string } {
  const sender = options.sender ?? SENDER;
  const editor = options.editor ?? SENDER;
  const info = Buffer.concat([
    Buffer.from(options.targetId, 'utf8'),
    Buffer.from(toPlainJid(sender), 'utf8'),
    Buffer.from(toPlainJid(editor), 'utf8'),
    Buffer.from('Message Edit', 'utf8'),
  ]);
  const key = Buffer.from(hkdfSync('sha256', secret, Buffer.alloc(0), info, 32));
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);

  return {
    encPayload: body.toString('base64'),
    encIv: iv.toString('base64'),
    originalSenderJid: sender,
    editorJid: editor,
  };
}

describe('openSealedEdit', () => {
  const secret = randomBytes(32);
  const secretBase64 = secret.toString('base64');

  it('abre a edição cifrada e devolve o texto novo', () => {
    const sealed = seal(secret, editProto(conversation('Bom dia! Na verdade é para amanhã.')), {
      targetId: 'ORIGINAL1',
    });

    expect(openSealedEdit(secretBase64, sealed, 'ORIGINAL1')).toBe(
      'Bom dia! Na verdade é para amanhã.',
    );
  });

  it('lê também a edição que vem como extendedTextMessage', () => {
    const sealed = seal(secret, editProto(extendedText('Texto com link editado')), {
      targetId: 'ORIGINAL1',
    });

    expect(openSealedEdit(secretBase64, sealed, 'ORIGINAL1')).toBe('Texto com link editado');
  });

  it('ignora o sufixo do aparelho no JID', () => {
    const sealed = seal(secret, editProto(conversation('Com aparelho')), {
      targetId: 'ORIGINAL1',
      editor: '5588967841100:12@s.whatsapp.net',
    });

    expect(openSealedEdit(secretBase64, sealed, 'ORIGINAL1')).toBe('Com aparelho');
  });

  it('devolve vazio quando o segredo é de outra mensagem', () => {
    const sealed = seal(secret, editProto(conversation('Não abre')), { targetId: 'ORIGINAL1' });

    expect(openSealedEdit(randomBytes(32).toString('base64'), sealed, 'ORIGINAL1')).toBe('');
  });

  it('devolve vazio quando o id da original não é o da derivação', () => {
    const sealed = seal(secret, editProto(conversation('Não abre')), { targetId: 'ORIGINAL1' });

    expect(openSealedEdit(secretBase64, sealed, 'OUTRA')).toBe('');
  });

  it('devolve vazio sem segredo guardado, sem estourar', () => {
    const sealed = seal(secret, editProto(conversation('Não abre')), { targetId: 'ORIGINAL1' });

    expect(openSealedEdit('', sealed, 'ORIGINAL1')).toBe('');
  });
});
