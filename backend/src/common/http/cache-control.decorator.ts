import { Header } from '@nestjs/common';

/**
 * Deixa a CDN da Vercel responder no lugar da função.
 *
 * Só serve em rota pública: resposta com dado de uma sessão não pode ficar num
 * cache compartilhado. `s-maxage` vale só para a CDN (o navegador não guarda,
 * por causa do `max-age=0`) e `stale-while-revalidate` deixa a CDN servir a
 * cópia velha enquanto busca a nova, então a função nem é invocada.
 */
export function PublicCache(sMaxAgeSeconds: number, staleSeconds: number): MethodDecorator {
  return Header(
    'Cache-Control',
    `public, max-age=0, s-maxage=${String(sMaxAgeSeconds)}, stale-while-revalidate=${String(staleSeconds)}`,
  );
}
