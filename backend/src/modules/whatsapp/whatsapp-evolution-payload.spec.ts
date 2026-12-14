import { readEvolutionDelivery } from './whatsapp-evolution-payload';

const CONTACT = '5531999990000@s.whatsapp.net';

function upsert(data: Record<string, unknown>): Record<string, unknown> {
  return { event: 'messages.upsert', instance: 'azuos', data };
}

describe('whatsapp-evolution-payload', () => {
  it('lê o texto, o contato e a hora da mensagem recebida', () => {
    const delivery = readEvolutionDelivery(
      upsert({
        key: { remoteJid: CONTACT, id: 'BAE5A1B2', fromMe: false },
        pushName: 'Ana Cliente',
        messageTimestamp: 1764200000,
        message: { conversation: 'Bom dia, preciso de ajuda' },
      }),
    );

    expect(delivery.messages).toHaveLength(1);
    expect(delivery.messages[0]).toMatchObject({
      waMessageId: 'BAE5A1B2',
      from: '5531999990000',
      type: 'text',
      body: 'Bom dia, preciso de ajuda',
    });
    expect(delivery.messages[0]?.sentAt.toISOString()).toBe('2025-11-26T23:33:20.000Z');
    expect(delivery.contacts).toEqual([{ waId: '5531999990000', profileName: 'Ana Cliente' }]);
  });

  it('aceita o nome do evento em maiúsculas com sublinhado', () => {
    const delivery = readEvolutionDelivery({
      event: 'MESSAGES_UPSERT',
      instance: 'azuos',
      data: {
        key: { remoteJid: CONTACT, id: 'BAE5', fromMe: false },
        message: { extendedTextMessage: { text: 'oi' } },
      },
    });

    expect(delivery.event).toBe('messages.upsert');
    expect(delivery.messages[0]?.body).toBe('oi');
  });

  it('guarda o base64 da mídia, a legenda e o tipo', () => {
    const delivery = readEvolutionDelivery(
      upsert({
        key: { remoteJid: CONTACT, id: 'IMG1', fromMe: false },
        message: {
          imageMessage: { mimetype: 'image/jpeg', caption: 'segue a foto' },
          base64: 'data:image/jpeg;base64,QUJD',
        },
      }),
    );

    expect(delivery.messages[0]).toMatchObject({
      type: 'image',
      body: 'segue a foto',
      caption: 'segue a foto',
      mime: 'image/jpeg',
      mediaBase64: 'QUJD',
    });
  });

  it('trata o áudio de voz e o documento com nome', () => {
    const audio = readEvolutionDelivery(
      upsert({
        key: { remoteJid: CONTACT, id: 'AUD1', fromMe: false },
        message: { audioMessage: { mimetype: 'audio/ogg; codecs=opus', ptt: true } },
      }),
    );
    const document = readEvolutionDelivery(
      upsert({
        key: { remoteJid: CONTACT, id: 'DOC1', fromMe: false },
        message: {
          documentMessage: { mimetype: 'application/pdf', fileName: 'contrato.pdf' },
        },
      }),
    );

    expect(audio.messages[0]).toMatchObject({ type: 'audio', mime: 'audio/ogg; codecs=opus' });
    expect(document.messages[0]).toMatchObject({
      type: 'document',
      body: 'contrato.pdf',
      filename: 'contrato.pdf',
    });
  });

  it('lê a citação e a resposta de botão', () => {
    const quoted = readEvolutionDelivery(
      upsert({
        key: { remoteJid: CONTACT, id: 'Q1', fromMe: false },
        message: {
          extendedTextMessage: { text: 'isso', contextInfo: { stanzaId: 'ORIGINAL' } },
        },
      }),
    );
    const button = readEvolutionDelivery(
      upsert({
        key: { remoteJid: CONTACT, id: 'B1', fromMe: false },
        message: {
          buttonsResponseMessage: {
            selectedButtonId: 'op-2',
            selectedDisplayText: 'Falar com alguém',
          },
        },
      }),
    );

    expect(quoted.messages[0]?.replyTo).toBe('ORIGINAL');
    expect(button.messages[0]).toMatchObject({
      type: 'interactive',
      body: 'Falar com alguém',
      payload: { kind: 'button_reply', id: 'op-2', title: 'Falar com alguém' },
    });
  });

  it('ignora grupo, status e o eco da própria mensagem', () => {
    const group = readEvolutionDelivery(
      upsert({
        key: { remoteJid: '120363000000000000@g.us', id: 'G1', fromMe: false },
        message: { conversation: 'bom dia a todos' },
      }),
    );
    const status = readEvolutionDelivery(
      upsert({
        key: { remoteJid: 'status@broadcast', id: 'S1', fromMe: false },
        message: { conversation: 'status' },
      }),
    );
    const mine = readEvolutionDelivery(
      upsert({
        key: { remoteJid: CONTACT, id: 'M1', fromMe: true },
        message: { conversation: 'resposta minha' },
      }),
    );

    for (const delivery of [group, status, mine]) {
      expect(delivery.messages).toEqual([]);
      expect(delivery.contacts).toEqual([]);
      expect(delivery.ignored).toBe('no-inbound-message');
    }
  });

  it('traduz o acknowledgement em status da mensagem', () => {
    const read = readEvolutionDelivery({
      event: 'messages.update',
      instance: 'azuos',
      data: [{ keyId: 'OUT1', status: 'READ' }],
    });
    const failed = readEvolutionDelivery({
      event: 'messages.update',
      instance: 'azuos',
      data: { key: { id: 'OUT2' }, status: 'ERROR' },
    });
    const unknown = readEvolutionDelivery({
      event: 'messages.update',
      instance: 'azuos',
      data: { keyId: 'OUT3', status: 'DELETED' },
    });

    expect(read.statuses[0]).toMatchObject({ waMessageId: 'OUT1', status: 'read' });
    expect(failed.statuses[0]?.status).toBe('failed');
    expect(failed.statuses[0]?.error).not.toBeNull();
    expect(unknown.statuses).toEqual([]);
  });

  it('lê o recibo como número e dentro do update cru', () => {
    const flat = readEvolutionDelivery({
      event: 'messages.update',
      instance: 'azuos',
      data: { keyId: 'OUT4', status: 3 },
    });
    const raw = readEvolutionDelivery({
      event: 'MESSAGES_UPDATE',
      instance: 'azuos',
      data: [{ key: { id: 'OUT5', fromMe: true }, update: { status: 4 } }],
    });
    const ack = readEvolutionDelivery({
      event: 'messages.update',
      instance: 'azuos',
      data: { key: { id: 'OUT6' }, ack: 'DELIVERY_ACK' },
    });

    expect(flat.statuses[0]).toMatchObject({ waMessageId: 'OUT4', status: 'delivered' });
    expect(raw.statuses[0]).toMatchObject({ waMessageId: 'OUT5', status: 'read' });
    expect(ack.statuses[0]).toMatchObject({ waMessageId: 'OUT6', status: 'delivered' });
  });

  it('lê o estado da conexão e o QR Code', () => {
    const open = readEvolutionDelivery({
      event: 'connection.update',
      instance: 'azuos',
      data: { state: 'open' },
    });
    const down = readEvolutionDelivery({
      event: 'CONNECTION_UPDATE',
      instance: 'azuos',
      data: { state: 'close', statusReason: 401 },
    });
    const qr = readEvolutionDelivery({
      event: 'qrcode.updated',
      instance: 'azuos',
      data: { qrcode: { base64: 'data:image/png;base64,QQ==', code: '2@abc' } },
    });

    expect(open.state).toBe('open');
    expect(down.state).toBe('close');
    expect(qr.qrCode).toBe('data:image/png;base64,QQ==');
  });

  it('lê a edição do cliente como mudança da mensagem original', () => {
    const delivery = readEvolutionDelivery(
      upsert({
        key: { remoteJid: CONTACT, id: 'EDIT1', fromMe: false },
        messageTimestamp: 1764200100,
        message: {
          protocolMessage: {
            type: 'MESSAGE_EDIT',
            key: { remoteJid: CONTACT, id: 'BAE5A1B2', fromMe: false },
            editedMessage: { conversation: 'Bom dia, era outro endereço' },
          },
        },
      }),
    );

    expect(delivery.messages).toEqual([]);
    expect(delivery.updates).toHaveLength(1);
    expect(delivery.updates[0]).toMatchObject({
      kind: 'edit',
      targetId: 'BAE5A1B2',
      body: 'Bom dia, era outro endereço',
      from: '5531999990000',
    });
  });

  it('lê a edição com o tipo numérico e com o editedMessage por fora', () => {
    const numeric = readEvolutionDelivery(
      upsert({
        key: { remoteJid: CONTACT, id: 'EDIT2', fromMe: false },
        message: {
          protocolMessage: {
            type: 14,
            key: { id: 'BAE5A1B2' },
            editedMessage: { message: { extendedTextMessage: { text: 'texto novo' } } },
          },
        },
      }),
    );
    const flattened = readEvolutionDelivery({
      event: 'messages.update',
      instance: 'azuos',
      data: {
        key: { remoteJid: CONTACT, id: 'BAE5A1B2', fromMe: false },
        message: { editedMessage: { message: { conversation: 'texto corrigido' } } },
      },
    });

    expect(numeric.updates[0]).toMatchObject({ kind: 'edit', body: 'texto novo' });
    expect(flattened.updates[0]).toMatchObject({
      kind: 'edit',
      targetId: 'BAE5A1B2',
      body: 'texto corrigido',
    });
    expect(flattened.ignored).toBeNull();
  });

  it('lê a exclusão pelo cliente e a reação sem criar mensagem', () => {
    const revoked = readEvolutionDelivery(
      upsert({
        key: { remoteJid: CONTACT, id: 'DEL1', fromMe: false },
        message: { protocolMessage: { type: 'REVOKE', key: { id: 'BAE5A1B2' } } },
      }),
    );
    const numeric = readEvolutionDelivery(
      upsert({
        key: { remoteJid: CONTACT, id: 'DEL2', fromMe: false },
        message: { protocolMessage: { type: 0, key: { id: 'BAE5A1B3' } } },
      }),
    );
    const reaction = readEvolutionDelivery(
      upsert({
        key: { remoteJid: CONTACT, id: 'REACT1', fromMe: false },
        message: { reactionMessage: { text: '👍', key: { id: 'BAE5A1B2' } } },
      }),
    );

    expect(revoked.messages).toEqual([]);
    expect(revoked.updates[0]).toMatchObject({ kind: 'revoke', targetId: 'BAE5A1B2' });
    expect(numeric.updates[0]).toMatchObject({ kind: 'revoke', targetId: 'BAE5A1B3' });
    expect(reaction.messages).toEqual([]);
    expect(reaction.updates[0]).toMatchObject({
      kind: 'reaction',
      targetId: 'BAE5A1B2',
      body: '👍',
    });
  });

  it('trata a edição cifrada como mudança e guarda o envelope', () => {
    const delivery = readEvolutionDelivery(
      upsert({
        key: { remoteJid: CONTACT, id: 'SEAL1', fromMe: false },
        message: {
          messageContextInfo: {},
          secretEncryptedMessage: {
            targetMessageKey: { remoteJid: CONTACT, fromMe: false, id: 'BAE5A1B2' },
            encPayload: 'ZW5jcnlwdGVk',
            encIv: 'aXZpdml2aXZpdml2',
            secretEncType: 'MESSAGE_EDIT',
          },
        },
      }),
    );

    expect(delivery.messages).toEqual([]);
    expect(delivery.updates[0]).toMatchObject({
      kind: 'edit',
      targetId: 'BAE5A1B2',
      body: '',
      sealed: {
        encPayload: 'ZW5jcnlwdGVk',
        encIv: 'aXZpdml2aXZpdml2',
        originalSenderJid: CONTACT,
        editorJid: CONTACT,
      },
    });
  });

  it('guarda o messageSecret da mensagem recebida, que abre a edição depois', () => {
    const delivery = readEvolutionDelivery(
      upsert({
        key: { remoteJid: CONTACT, id: 'SECRET1', fromMe: false },
        message: {
          conversation: 'Bom dia!',
          messageContextInfo: { messageSecret: 'c2VncmVkbw==' },
        },
      }),
    );

    expect(delivery.messages[0]).toMatchObject({
      waMessageId: 'SECRET1',
      body: 'Bom dia!',
      messageSecret: 'c2VncmVkbw==',
    });
  });

  it('aceita o segredo serializado como Buffer em JSON', () => {
    const delivery = readEvolutionDelivery(
      upsert({
        key: { remoteJid: CONTACT, id: 'SECRET2', fromMe: false },
        message: {
          conversation: 'Boa tarde!',
          messageContextInfo: { messageSecret: { type: 'Buffer', data: [1, 2, 3] } },
        },
      }),
    );

    expect(delivery.messages[0]?.messageSecret).toBe(Buffer.from([1, 2, 3]).toString('base64'));
  });

  it('descarta o protocolMessage que não é edição nem exclusão', () => {
    const delivery = readEvolutionDelivery(
      upsert({
        key: { remoteJid: CONTACT, id: 'PROTO1', fromMe: false },
        message: { protocolMessage: { type: 'HISTORY_SYNC_NOTIFICATION' } },
      }),
    );

    expect(delivery.messages).toEqual([]);
    expect(delivery.updates).toEqual([]);
    expect(delivery.ignored).toBe('no-inbound-message');
  });

  it('não age em evento que o módulo não trata', () => {
    const delivery = readEvolutionDelivery({
      event: 'presence.update',
      instance: 'azuos',
      data: {},
    });

    expect(delivery.ignored).toBe('event-not-handled:presence.update');
    expect(delivery.messages).toEqual([]);
  });
});
