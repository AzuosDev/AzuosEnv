/**
 * Em host serverless (Vercel) a função morre entre as requisições: cron não
 * dispara e sincronizar os jobs no boot só paga ida ao banco em todo cold start.
 * `SCHEDULERS=on|off` força o comportamento; sem ela, liga fora da Vercel.
 */
export function schedulersEnabled(): boolean {
  const flag = process.env.SCHEDULERS;

  if (flag === 'on' || flag === 'off') {
    return flag === 'on';
  }

  return !process.env.VERCEL;
}

/**
 * Host serverless (Vercel): sistema de arquivos somente-leitura fora de /tmp e
 * processo que morre entre requisições. Quem grava arquivo precisa saber disso.
 */
export function isServerless(): boolean {
  return Boolean(process.env.VERCEL);
}

/**
 * Trabalho que precisa terminar depois da resposta. Na Vercel a função pode ser
 * congelada assim que o 200 sai, então quem segura a instância é o `waitUntil`
 * do runtime; fora dela o processo continua vivo e basta deixar a promessa
 * correndo. Em nenhum dos dois casos o chamador espera.
 */
export function runAfterResponse(work: Promise<unknown>): void {
  if (!isServerless()) {
    return;
  }

  // Import tardio: fora da Vercel o pacote nunca é carregado, e no cold start
  // ele só entra quando há mesmo trabalho de fundo.
  void import('@vercel/functions').then(({ waitUntil }) => waitUntil(work)).catch(() => undefined);
}
