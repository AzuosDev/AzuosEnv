import type { CalendarEvent, TimeEntry } from '@/api/types';

/**
 * O mínimo que a régua precisa de uma tarefa com prazo. A agenda devolve
 * `PlannerTask` e a Home tem `Task`: o modelo não pede nenhum dos dois inteiro.
 */
export interface DueTaskLike {
  id: string;
  customId: string;
  name: string;
  dueAt: string | null;
}

/** Janela padrão da régua, em horas locais. Os dados podem alargá-la. */
export const DEFAULT_START_HOUR = 8;
export const DEFAULT_END_HOUR = 20;

/** Largura mínima de um bloco, em porcentagem, para ele não sumir na régua. */
const MIN_WIDTH_PCT = 0.8;

export interface DayWindow {
  startHour: number;
  endHour: number;
}

export interface DayEvent {
  id: string;
  title: string;
  timeLabel: string;
  leftPct: number;
  widthPct: number;
  allDay: boolean;
}

export interface DayTracked {
  id: string;
  leftPct: number;
  widthPct: number;
  /** Lançamento ainda aberto: é o pedaço que cresce até o marcador do agora. */
  live: boolean;
}

export interface DayDue {
  id: string;
  customId: string;
  name: string;
  timeLabel: string;
  leftPct: number;
  overdue: boolean;
}

export interface DayLine {
  window: DayWindow;
  /** Horas marcadas no eixo, já espaçadas para caber. */
  hours: number[];
  events: DayEvent[];
  tracked: DayTracked[];
  due: DayDue[];
  /** Posição do agora; null quando o relógio está fora da janela. */
  nowPct: number | null;
  trackedMinutes: number;
  allDay: DayEvent[];
  empty: boolean;
}

export interface DayLineInput {
  day: Date;
  now: Date;
  events: CalendarEvent[];
  dueTasks: DueTaskLike[];
  entries: TimeEntry[];
}

function startOfDay(day: Date): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate());
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Hora decimal local (13:30 vira 13.5); fora do dia satura em 0 ou 24. */
function hourOf(at: Date, day: Date): number {
  const base = startOfDay(day).getTime();
  const hours = (at.getTime() - base) / 3_600_000;

  return Math.min(Math.max(hours, 0), 24);
}

function parse(iso: string | null | undefined): Date | null {
  if (!iso) {
    return null;
  }

  const date = new Date(iso);

  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatHourLabel(at: Date): string {
  return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(at);
}

/**
 * Janela que cobre tudo o que o dia tem: começa na padrão e só abre para fora
 * quando um compromisso, um prazo ou um lançamento cai antes ou depois dela.
 */
export function windowOf(hours: number[]): DayWindow {
  let startHour = DEFAULT_START_HOUR;
  let endHour = DEFAULT_END_HOUR;

  for (const hour of hours) {
    startHour = Math.min(startHour, Math.floor(hour));
    endHour = Math.max(endHour, Math.ceil(hour));
  }

  return {
    startHour: Math.max(startHour, 0),
    endHour: Math.min(Math.max(endHour, startHour + 1), 24),
  };
}

/** Porcentagem do instante dentro da janela; null quando está fora dela. */
export function pointPct(hour: number, window: DayWindow): number | null {
  const span = window.endHour - window.startHour;

  if (span <= 0 || hour < window.startHour || hour > window.endHour) {
    return null;
  }

  return ((hour - window.startHour) / span) * 100;
}

/** Marcas do eixo: de 1 em 1 hora quando cabe, senão de 2 em 2 ou de 3 em 3. */
export function axisHours(window: DayWindow): number[] {
  const span = window.endHour - window.startHour;
  const step = span <= 8 ? 1 : span <= 14 ? 2 : 3;
  const hours: number[] = [];

  for (let hour = window.startHour; hour <= window.endHour; hour += step) {
    hours.push(hour);
  }

  if (hours[hours.length - 1] !== window.endHour) {
    hours.push(window.endHour);
  }

  return hours;
}

function spanPct(
  from: number,
  to: number,
  window: DayWindow,
): { leftPct: number; widthPct: number } | null {
  const span = window.endHour - window.startHour;

  if (span <= 0) {
    return null;
  }

  const left = Math.max(from, window.startHour);
  const right = Math.min(to, window.endHour);

  if (right <= window.startHour || left >= window.endHour) {
    return null;
  }

  const leftPct = ((left - window.startHour) / span) * 100;
  const widthPct = Math.max(((right - left) / span) * 100, MIN_WIDTH_PCT);

  return { leftPct, widthPct: Math.min(widthPct, 100 - leftPct) };
}

/**
 * A régua do dia: compromissos, prazos e tempo já registrado em uma linha só,
 * com o marcador do agora. Função pura — a tela só desenha o que ela devolve.
 */
export function buildDayLine({ day, now, events, dueTasks, entries }: DayLineInput): DayLine {
  const dayEvents = events
    .map((event) => ({ event, start: parse(event.start), end: parse(event.end) }))
    .filter(
      (item): item is { event: CalendarEvent; start: Date; end: Date } =>
        item.start !== null && item.end !== null && isSameDay(item.start, day),
    );
  const timed = dayEvents.filter((item) => !item.event.allDay);
  const allDayItems = dayEvents.filter((item) => item.event.allDay);

  const dueItems = dueTasks
    .map((task) => ({ task, at: parse(task.dueAt) }))
    .filter(
      (item): item is { task: DueTaskLike; at: Date } =>
        item.at !== null && isSameDay(item.at, day),
    );

  const trackedItems = entries
    .map((entry) => ({ entry, start: parse(entry.start), end: parse(entry.end) }))
    .filter(
      (item): item is { entry: TimeEntry; start: Date; end: Date | null } =>
        item.start !== null && isSameDay(item.start, day),
    );

  const marks = [
    ...timed.flatMap((item) => [hourOf(item.start, day), hourOf(item.end, day)]),
    ...dueItems.map((item) => hourOf(item.at, day)),
    ...trackedItems.flatMap((item) => [hourOf(item.start, day), hourOf(item.end ?? now, day)]),
    ...(isSameDay(now, day) ? [hourOf(now, day)] : []),
  ];
  const window = windowOf(marks);

  const builtEvents: DayEvent[] = [];

  for (const item of timed) {
    const span = spanPct(hourOf(item.start, day), hourOf(item.end, day), window);

    if (span) {
      builtEvents.push({
        id: item.event.id,
        title: item.event.title,
        timeLabel: formatHourLabel(item.start),
        allDay: false,
        ...span,
      });
    }
  }

  const tracked: DayTracked[] = [];
  let trackedMinutes = 0;

  for (const item of trackedItems) {
    const finish = item.end ?? now;
    const span = spanPct(hourOf(item.start, day), hourOf(finish, day), window);

    trackedMinutes += Math.max(Math.round((finish.getTime() - item.start.getTime()) / 60_000), 0);

    if (span) {
      tracked.push({ id: item.entry.id, live: item.end === null, ...span });
    }
  }

  const due: DayDue[] = [];

  for (const item of dueItems) {
    const pct = pointPct(hourOf(item.at, day), window);

    if (pct !== null) {
      due.push({
        id: item.task.id,
        customId: item.task.customId,
        name: item.task.name,
        timeLabel: formatHourLabel(item.at),
        leftPct: pct,
        overdue: item.at.getTime() < now.getTime(),
      });
    }
  }

  return {
    window,
    hours: axisHours(window),
    events: builtEvents,
    tracked,
    due,
    nowPct: isSameDay(now, day) ? pointPct(hourOf(now, day), window) : null,
    trackedMinutes,
    allDay: allDayItems.map((item) => ({
      id: item.event.id,
      title: item.event.title,
      timeLabel: 'dia inteiro',
      leftPct: 0,
      widthPct: 100,
      allDay: true,
    })),
    empty: builtEvents.length === 0 && tracked.length === 0 && due.length === 0,
  };
}

/** Limites do dia em UTC ISO, que é como os endpoints de agenda recortam. */
export function dayRange(day: Date): { from: string; to: string } {
  const from = startOfDay(day);
  const to = new Date(from.getTime() + 24 * 3_600_000 - 1);

  return { from: from.toISOString(), to: to.toISOString() };
}
