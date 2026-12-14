import type { QueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/api/keys';
import type { WaConversationItem, WaMessage, WaMessageStatus } from '@/api/types';

/**
 * Cache da Central aplicado na mão.
 *
 * O evento de tempo real já traz a mensagem inteira, então a tela não precisa
 * perguntar nada ao servidor para mostrá-la: refazer a lista e a conversa a
 * cada evento colocava duas chamadas (e o tempo da função serverless) entre a
 * mensagem chegar e aparecer. Aqui o evento entra direto no cache.
 */

export interface WaPage<T> {
  items: T[];
  nextCursor: string | null;
}

export interface WaPages<T> {
  pages: WaPage<T>[];
  pageParams: unknown[];
}

/** Prefixo das listas de conversa (qualquer aba ou busca). */
function listPrefix(wsId: string): readonly unknown[] {
  return ['workspaces', wsId, 'whatsapp', 'conversations', 'list'];
}

/* Funções puras ---------------------------------------------------------- */

/**
 * Insere a mensagem na primeira página, a mais nova (as páginas descem do mais
 * recente). Mensagem que já está lá é substituída — é o que troca a mensagem
 * otimista pela que o servidor gravou, e o que torna o evento repetido inócuo.
 */
export function withMessage(
  data: WaPages<WaMessage> | undefined,
  message: WaMessage,
  replaceId?: string,
): WaPages<WaMessage> | undefined {
  if (!data || data.pages.length === 0) {
    return data;
  }

  const ids = new Set([message.id, ...(replaceId ? [replaceId] : [])]);
  const pages = data.pages.map((page) => ({
    ...page,
    items: page.items.filter((item) => !ids.has(item.id)),
  }));
  const first = pages[0];

  if (!first) {
    return data;
  }

  return { ...data, pages: [{ ...first, items: [message, ...first.items] }, ...pages.slice(1)] };
}

/**
 * Mensagem que mudou depois de gravada (editada, apagada pelo cliente ou com
 * reação nova) no lugar da antiga. O que não está no cache é ignorado.
 */
export function withUpdatedMessage(
  data: WaPages<WaMessage> | undefined,
  message: WaMessage,
): WaPages<WaMessage> | undefined {
  if (!data) {
    return data;
  }

  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.map((item) => (item.id === message.id ? message : item)),
    })),
  };
}

/** Novo status de uma mensagem; o que não existe no cache é ignorado. */
export function withMessageStatus(
  data: WaPages<WaMessage> | undefined,
  messageId: string,
  status: WaMessageStatus,
): WaPages<WaMessage> | undefined {
  if (!data) {
    return data;
  }

  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.map((item) => (item.id === messageId ? { ...item, status } : item)),
    })),
  };
}

export function hasConversation(
  data: WaPages<WaConversationItem> | undefined,
  conversationId: string,
): boolean {
  return (data?.pages ?? []).some((page) => page.items.some((item) => item.id === conversationId));
}

/** Campos novos da conversa, sem mexer na ordem da lista. */
export function withConversation(
  data: WaPages<WaConversationItem> | undefined,
  conversationId: string,
  patch: Partial<WaConversationItem>,
): WaPages<WaConversationItem> | undefined {
  if (!data) {
    return data;
  }

  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.map((item) => (item.id === conversationId ? { ...item, ...patch } : item)),
    })),
  };
}

/**
 * Conversa com mensagem nova: sobe para o topo, como em qualquer WhatsApp. A
 * linha sai de onde estava e volta no começo da primeira página.
 */
export function withConversationOnTop(
  data: WaPages<WaConversationItem> | undefined,
  conversationId: string,
  patch: Partial<WaConversationItem>,
): WaPages<WaConversationItem> | undefined {
  if (!data || data.pages.length === 0) {
    return data;
  }

  const current = data.pages
    .flatMap((page) => page.items)
    .find((item) => item.id === conversationId);

  if (!current) {
    return data;
  }

  const pages = data.pages.map((page) => ({
    ...page,
    items: page.items.filter((item) => item.id !== conversationId),
  }));
  const first = pages[0];

  if (!first) {
    return data;
  }

  return {
    ...data,
    pages: [{ ...first, items: [{ ...current, ...patch }, ...first.items] }, ...pages.slice(1)],
  };
}

/**
 * Mensagem local do envio, mostrada na hora com o relógio de "pendente". Ela é
 * substituída pela que o servidor devolve (mesmo `replaceId`), ou removida se o
 * envio falhar. Sem ela a tela só mostrava o que foi escrito depois da volta da
 * API e do provedor — quase um segundo de nada.
 */
export function optimisticWaMessage(input: {
  wsId: string;
  conversationId: string;
  body: string;
  type?: WaMessage['type'];
  replyTo?: string | null;
  authorId?: string | null;
}): WaMessage {
  const now = new Date().toISOString();

  return {
    id: `local-${String(Date.now())}-${Math.random().toString(36).slice(2, 8)}`,
    workspaceId: input.wsId,
    conversationId: input.conversationId,
    waMessageId: null,
    direction: 'outbound',
    type: input.type ?? 'text',
    body: input.body,
    media: null,
    payload: null,
    replyTo: input.replyTo ?? null,
    status: 'pending',
    error: null,
    authorId: input.authorId ?? null,
    fromBot: false,
    editedAt: null,
    revokedAt: null,
    reactions: [],
    sentAt: now,
    createdAt: now,
    updatedAt: now,
  };
}

/** Tira do cache a mensagem local de um envio que falhou. */
export function dropWaMessage(
  data: WaPages<WaMessage> | undefined,
  messageId: string,
): WaPages<WaMessage> | undefined {
  if (!data) {
    return data;
  }

  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.filter((item) => item.id !== messageId),
    })),
  };
}

/* Ligação com o TanStack Query ------------------------------------------- */

export function removeWaMessage(
  client: QueryClient,
  wsId: string,
  conversationId: string,
  messageId: string,
): void {
  client.setQueryData<WaPages<WaMessage>>(queryKeys.waMessages(wsId, conversationId), (data) =>
    dropWaMessage(data, messageId),
  );
}

export function putWaMessage(
  client: QueryClient,
  wsId: string,
  conversationId: string,
  message: WaMessage,
  replaceId?: string,
): void {
  client.setQueryData<WaPages<WaMessage>>(queryKeys.waMessages(wsId, conversationId), (data) =>
    withMessage(data, message, replaceId),
  );
}

/**
 * Mensagem alterada: troca a bolha na conversa e, quando ela é a última da
 * conversa, a prévia da linha da lista.
 */
export function patchWaMessage(
  client: QueryClient,
  wsId: string,
  conversationId: string,
  message: WaMessage,
): void {
  client.setQueryData<WaPages<WaMessage>>(queryKeys.waMessages(wsId, conversationId), (data) =>
    withUpdatedMessage(data, message),
  );

  for (const [key, data] of client.getQueriesData<WaPages<WaConversationItem>>({
    queryKey: listPrefix(wsId),
  })) {
    if (!data) {
      continue;
    }

    client.setQueryData<WaPages<WaConversationItem>>(key, (current) =>
      current
        ? {
            ...current,
            pages: current.pages.map((page) => ({
              ...page,
              items: page.items.map((item) =>
                item.id === conversationId && item.lastMessage?.id === message.id
                  ? { ...item, lastMessage: message }
                  : item,
              ),
            })),
          }
        : current,
    );
  }

  client.setQueryData<WaConversationItem>(
    queryKeys.waConversation(wsId, conversationId),
    (current) =>
      current && current.lastMessage?.id === message.id
        ? { ...current, lastMessage: message }
        : current,
  );
}

export function patchWaMessageStatus(
  client: QueryClient,
  wsId: string,
  conversationId: string,
  messageId: string,
  status: WaMessageStatus,
): void {
  client.setQueryData<WaPages<WaMessage>>(queryKeys.waMessages(wsId, conversationId), (data) =>
    withMessageStatus(data, messageId, status),
  );
}

/**
 * Linha da conversa em todas as abas em cache, mais a conversa aberta.
 * Devolve falso quando ela não está em nenhuma lista: aí é conversa nova (ou de
 * outra aba do filtro) e só o servidor sabe montá-la, então quem chamou refaz.
 */
export function patchWaConversation(
  client: QueryClient,
  wsId: string,
  conversationId: string,
  patch: Partial<WaConversationItem>,
  options: { onTop?: boolean } = {},
): boolean {
  const caches = client.getQueriesData<WaPages<WaConversationItem>>({
    queryKey: listPrefix(wsId),
  });
  let found = false;

  for (const [key, data] of caches) {
    if (!hasConversation(data, conversationId)) {
      continue;
    }

    found = true;
    client.setQueryData<WaPages<WaConversationItem>>(key, (current) =>
      options.onTop
        ? withConversationOnTop(current, conversationId, patch)
        : withConversation(current, conversationId, patch),
    );
  }

  client.setQueryData<WaConversationItem>(
    queryKeys.waConversation(wsId, conversationId),
    (current) => (current ? { ...current, ...patch } : current),
  );

  return found;
}
