import { describe, expect, it } from 'vitest';
import type { WaConversationItem, WaMessage } from '@/api/types';
import {
  dropWaMessage,
  hasConversation,
  optimisticWaMessage,
  withConversation,
  withConversationOnTop,
  withMessage,
  withMessageStatus,
  type WaPages,
} from './cache';

function message(id: string, overrides: Partial<WaMessage> = {}): WaMessage {
  return {
    ...optimisticWaMessage({ wsId: 'w1', conversationId: 'c1', body: id }),
    id,
    ...overrides,
  };
}

function messagePages(...pages: WaMessage[][]): WaPages<WaMessage> {
  return {
    pages: pages.map((items) => ({ items, nextCursor: null })),
    pageParams: pages.map(() => undefined),
  };
}

function conversation(id: string, overrides: Partial<WaConversationItem> = {}): WaConversationItem {
  return {
    id,
    unreadCount: 0,
    status: 'open',
    lastMessageAt: null,
    lastMessage: null,
    contact: null,
    ...overrides,
  } as WaConversationItem;
}

function conversationPages(...pages: WaConversationItem[][]): WaPages<WaConversationItem> {
  return {
    pages: pages.map((items) => ({ items, nextCursor: null })),
    pageParams: pages.map(() => undefined),
  };
}

describe('withMessage', () => {
  it('a mensagem nova entra no começo da primeira página, a mais recente', () => {
    const data = withMessage(messagePages([message('b'), message('a')]), message('c'));

    expect(data?.pages[0]?.items.map((item) => item.id)).toEqual(['c', 'b', 'a']);
  });

  it('a mensagem que já está no cache não é duplicada', () => {
    const data = withMessage(messagePages([message('b'), message('a')]), message('b'));

    expect(data?.pages[0]?.items.map((item) => item.id)).toEqual(['b', 'a']);
  });

  it('o envio otimista é substituído pela mensagem gravada', () => {
    const data = withMessage(
      messagePages([message('local-1'), message('a')]),
      message('server-1'),
      'local-1',
    );

    expect(data?.pages[0]?.items.map((item) => item.id)).toEqual(['server-1', 'a']);
  });

  it('sem conversa em cache não há o que remendar', () => {
    expect(withMessage(undefined, message('a'))).toBeUndefined();
  });
});

describe('withMessageStatus', () => {
  it('troca o status da mensagem em qualquer página', () => {
    const data = withMessageStatus(
      messagePages([message('c')], [message('b', { status: 'sent' })]),
      'b',
      'read',
    );

    expect(data?.pages[1]?.items[0]?.status).toBe('read');
    expect(data?.pages[0]?.items[0]?.status).toBe('pending');
  });
});

describe('dropWaMessage', () => {
  it('tira a mensagem local do envio que falhou', () => {
    const data = dropWaMessage(messagePages([message('local-1'), message('a')]), 'local-1');

    expect(data?.pages[0]?.items.map((item) => item.id)).toEqual(['a']);
  });
});

describe('withConversationOnTop', () => {
  it('a conversa com mensagem nova sobe para o topo da lista', () => {
    const data = withConversationOnTop(
      conversationPages([conversation('a'), conversation('b')], [conversation('c')]),
      'c',
      { unreadCount: 2 },
    );

    expect(data?.pages[0]?.items.map((item) => item.id)).toEqual(['c', 'a', 'b']);
    expect(data?.pages[0]?.items[0]?.unreadCount).toBe(2);
    expect(data?.pages[1]?.items).toEqual([]);
  });

  it('conversa que não está em cache deixa a lista como está', () => {
    const pages = conversationPages([conversation('a')]);

    expect(withConversationOnTop(pages, 'z', { unreadCount: 1 })).toBe(pages);
  });
});

describe('withConversation', () => {
  it('remenda os campos sem mexer na ordem', () => {
    const data = withConversation(conversationPages([conversation('a'), conversation('b')]), 'b', {
      status: 'closed',
    });

    expect(data?.pages[0]?.items.map((item) => item.id)).toEqual(['a', 'b']);
    expect(data?.pages[0]?.items[1]?.status).toBe('closed');
  });
});

describe('hasConversation', () => {
  it('encontra a conversa em qualquer página', () => {
    const pages = conversationPages([conversation('a')], [conversation('b')]);

    expect(hasConversation(pages, 'b')).toBe(true);
    expect(hasConversation(pages, 'z')).toBe(false);
    expect(hasConversation(undefined, 'a')).toBe(false);
  });
});

describe('optimisticWaMessage', () => {
  it('a mensagem local sai pendente, de saída e sem id da Meta', () => {
    const local = optimisticWaMessage({ wsId: 'w1', conversationId: 'c1', body: 'oi' });

    expect(local.status).toBe('pending');
    expect(local.direction).toBe('outbound');
    expect(local.waMessageId).toBeNull();
    expect(local.body).toBe('oi');
  });
});
