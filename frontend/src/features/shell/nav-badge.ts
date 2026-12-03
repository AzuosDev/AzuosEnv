/** Texto do selo de não lidas para leitores de tela, no plural certo. */
export function unreadLabel(count: number): string {
  return count === 1 ? '1 mensagem não lida' : `${String(count)} mensagens não lidas`;
}
