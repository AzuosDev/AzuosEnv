/**
 * Avisos da equipe por WhatsApp: constantes e montagem dos textos. Tudo aqui é
 * puro, então as regras de formato são cobertas por teste unitário.
 */

/** Motivos de atendimento que a equipe pode ligar ou desligar. */
export const WA_ALERT_REASONS = ['newConversation', 'transfer', 'awaitingReply'] as const;
export type WaAlertReason = (typeof WA_ALERT_REASONS)[number];

/** O que cada linha da caixa de saída carrega. */
export const WA_ALERT_KINDS = [
  'newConversation',
  'transfer',
  'awaitingReply',
  'taskAssigned',
  'mention',
  'dailyDigest',
  'grouped',
] as const;
export type WaAlertKind = (typeof WA_ALERT_KINDS)[number];

export const WA_ALERT_STATUSES = ['pending', 'sent', 'failed', 'grouped'] as const;
export type WaAlertStatus = (typeof WA_ALERT_STATUSES)[number];

/** Toggles do perfil: cada um cobre um grupo de avisos. */
export interface WaAlertTopics {
  attendance: boolean;
  assigned: boolean;
  mentions: boolean;
  dueDates: boolean;
}

export function defaultWaAlertTopics(): WaAlertTopics {
  return { attendance: true, assigned: true, mentions: true, dueDates: true };
}

/** Qual toggle do perfil decide cada tipo de aviso. */
/**
 * Toggles de um perfil, com o padrão para o que não foi gravado. Serve tanto para
 * objeto simples quanto para o subdocumento do Mongoose, que não revela campo
 * nenhum quando espalhado com `...`.
 */
export function topicsOf(value: Partial<WaAlertTopics> | null | undefined): WaAlertTopics {
  return {
    attendance: value?.attendance !== false,
    assigned: value?.assigned !== false,
    mentions: value?.mentions !== false,
    dueDates: value?.dueDates !== false,
  };
}

export function topicOfKind(kind: WaAlertKind): keyof WaAlertTopics {
  if (kind === 'taskAssigned') {
    return 'assigned';
  }

  if (kind === 'mention') {
    return 'mentions';
  }

  return kind === 'dailyDigest' ? 'dueDates' : 'attendance';
}

/** Minutos sem repetir aviso da mesma conversa. */
export const DEFAULT_WA_ALERT_COOLDOWN_MINUTES = 10;
export const MAX_WA_ALERT_COOLDOWN_MINUTES = 24 * 60;

/** Espaçamento mínimo entre dois envios, para não afogar a Evolution. */
export const WA_ALERT_SPACING_MS = 1500;

/** Teto de avisos por destinatário em uma hora; o excedente vira um resumo. */
export const MAX_WA_ALERTS_PER_HOUR = 20;
export const WA_ALERT_WINDOW_MS = 60 * 60 * 1000;

/** Tentativas de envio antes de desistir da linha. */
export const MAX_WA_ALERT_ATTEMPTS = 3;

/** Linhas lidas em uma drenagem. */
export const MAX_WA_ALERT_BATCH = 100;

/** Espera da próxima tentativa: 30 s, 2 min, 8 min. */
export function waAlertBackoffMs(attempts: number): number {
  return 30_000 * Math.pow(4, Math.max(0, attempts - 1));
}

/** Prévia da mensagem dentro do aviso. */
export const WA_ALERT_PREVIEW_CHARS = 80;

/** Itens que o resumo diário lista antes do "e mais N". */
export const MAX_WA_DIGEST_ITEMS = 10;

/** Teto de tarefas que o resumo de uma pessoa lê. */
export const MAX_DUE_SCAN_PER_DIGEST = 200;

/** Corta o texto no limite e marca o corte, sem quebrar no meio de um espaço. */
export function previewOf(text: string, max = WA_ALERT_PREVIEW_CHARS): string {
  const clean = text.replace(/\s+/g, ' ').trim();

  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

/** Só os dígitos; é assim que o provedor recebe o destinatário. */
export function digitsOf(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** E.164 aceito no perfil: 8 a 15 dígitos, sem começar por zero. */
export const E164_PATTERN = /^\+?[1-9]\d{7,14}$/;

/** Número como o aviso o mostra. */
export function displayPhone(waId: string): string {
  const digits = digitsOf(waId);

  return digits.length === 0 ? '' : `+${digits}`;
}

/** Base dos links, sempre sem a barra final. */
export function frontendBase(url: string | undefined): string {
  return (url ?? 'http://localhost:5173').replace(/\/+$/, '');
}

const REASON_TITLES: Record<WaAlertReason, string> = {
  newConversation: 'Nova conversa',
  transfer: 'Conversa transferida para você',
  awaitingReply: 'Cliente aguardando resposta',
};

/**
 * Título do aviso. A transferência tem dois donos possíveis: o atendente que
 * recebeu a conversa e, quando o bot só devolve para a fila, a equipe inteira.
 */
export function waAlertReasonTitle(reason: WaAlertReason, toQueue = false): string {
  if (reason === 'transfer' && toQueue) {
    return 'Conversa transferida para a equipe';
  }

  return REASON_TITLES[reason];
}

export interface WaAttendanceAlertText {
  reason: WaAlertReason;
  contactName: string;
  contactWaId: string;
  preview: string;
  conversationId: string;
  frontendUrl: string;
  /** Transferência sem dono: o aviso vai para a fila, não para uma pessoa. */
  toQueue?: boolean;
}

export function attendanceAlertText(input: WaAttendanceAlertText): string {
  const base = frontendBase(input.frontendUrl);
  const name = input.contactName.trim().length > 0 ? input.contactName.trim() : 'Contato';

  return [
    `🔔 *${waAlertReasonTitle(input.reason, input.toQueue ?? false)}*`,
    `👤 ${name} (${displayPhone(input.contactWaId)})`,
    `💬 "${previewOf(input.preview)}"`,
    `👉 ${base}/whatsapp/conversas/${input.conversationId}`,
  ].join('\n');
}

export interface WaTaskAlertText {
  customId: string;
  name: string;
  listName: string;
  dueLabel: string;
  frontendUrl: string;
}

export function taskAssignedAlertText(input: WaTaskAlertText): string {
  const base = frontendBase(input.frontendUrl);

  return [
    '📌 *Nova tarefa para você*',
    `${input.customId} · ${input.name}`,
    `📁 ${input.listName}`,
    `📅 ${input.dueLabel}`,
    `👉 ${base}/t/${input.customId}`,
  ].join('\n');
}

export interface WaMentionAlertText {
  authorName: string;
  customId: string;
  name: string;
  excerpt: string;
  frontendUrl: string;
}

export function mentionAlertText(input: WaMentionAlertText): string {
  const base = frontendBase(input.frontendUrl);

  return [
    `💬 *${input.authorName} mencionou você*`,
    `${input.customId} · ${input.name}`,
    `"${previewOf(input.excerpt)}"`,
    `👉 ${base}/t/${input.customId}`,
  ].join('\n');
}

/** Uma tarefa dentro do resumo diário. */
export interface WaDigestItem {
  customId: string;
  name: string;
  dueLabel: string;
  overdue: boolean;
}

/**
 * Resumo diário em uma única mensagem: atrasadas primeiro, depois as que vencem
 * hoje, com no máximo dez linhas e o resto contado em "e mais N".
 */
export function dailyDigestText(items: WaDigestItem[], frontendUrl: string): string {
  const base = frontendBase(frontendUrl);
  const overdue = items.filter((item) => item.overdue);
  const today = items.filter((item) => !item.overdue);
  const ordered = [...overdue, ...today];
  const shown = ordered.slice(0, MAX_WA_DIGEST_ITEMS);
  const rest = ordered.length - shown.length;
  const lines = ['📅 *Suas tarefas de hoje*'];

  if (overdue.length > 0) {
    lines.push(`⚠️ Atrasadas: ${String(overdue.length)}`);
  }

  if (today.length > 0) {
    lines.push(`📌 Vencem hoje: ${String(today.length)}`);
  }

  for (const item of shown) {
    lines.push(
      `${item.overdue ? '⚠️' : '•'} ${item.customId} · ${previewOf(item.name, 60)} — ${item.dueLabel}`,
    );
  }

  if (rest > 0) {
    lines.push(`e mais ${String(rest)}`);
  }

  lines.push(`👉 ${base}/notificacoes`);

  return lines.join('\n');
}

/** Mensagem única que substitui os avisos que passaram do teto da hora. */
export function groupedAlertText(count: number, frontendUrl: string): string {
  const base = frontendBase(frontendUrl);

  return `Você tem ${String(count)} novos alertas 👉 ${base}/notificacoes`;
}
