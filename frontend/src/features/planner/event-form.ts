import type { CalendarEvent, CreateEventInput } from '@/api/types';
import { toDayKey } from '@/features/views/calendar-model';
import { minutesLabel, minutesOfDay } from './planner-model';

export type EventVisibility = NonNullable<CreateEventInput['visibility']>;

/** Rascunho do diálogo; tudo texto, como os campos do formulário. */
export interface EventDraft {
  title: string;
  day: string;
  endDay: string;
  start: string;
  end: string;
  allDay: boolean;
  recurrence: string;
  attendeeIds: string[];
  conference: boolean;
  meetUrl: string;
  location: string;
  description: string;
  visibility: EventVisibility;
  busy: boolean;
  /** Minutos antes do início; vazio usa o lembrete padrão da agenda. */
  reminder: string;
}

export const RECURRENCE_OPTIONS = [
  { value: '', label: 'Não se repete' },
  { value: 'FREQ=DAILY', label: 'Todo dia' },
  { value: 'FREQ=WEEKLY', label: 'Toda semana' },
  { value: 'FREQ=MONTHLY', label: 'Todo mês' },
  { value: 'FREQ=YEARLY', label: 'Todo ano' },
] as const;

export const REMINDER_OPTIONS = [
  { value: '', label: 'Lembrete padrão da agenda' },
  { value: '0', label: 'Na hora do evento' },
  { value: '5', label: '5 minutos antes' },
  { value: '10', label: '10 minutos antes' },
  { value: '15', label: '15 minutos antes' },
  { value: '30', label: '30 minutos antes' },
  { value: '60', label: '1 hora antes' },
  { value: '1440', label: '1 dia antes' },
] as const;

export const VISIBILITY_OPTIONS: { value: EventVisibility; label: string }[] = [
  { value: 'default', label: 'Visibilidade padrão' },
  { value: 'public', label: 'Público' },
  { value: 'private', label: 'Privado' },
];

export const BUSY_OPTIONS = [
  { value: 'busy', label: 'Ocupado' },
  { value: 'free', label: 'Livre' },
] as const;

/** Um dia inteiro termina na meia-noite seguinte, como no Google. */
const DAY_MS = 24 * 60 * 60 * 1000;

export function draftOf(event: CalendarEvent | null, day: string): EventDraft {
  if (!event) {
    return {
      title: '',
      day,
      endDay: day,
      start: '09:00',
      end: '10:00',
      allDay: false,
      recurrence: '',
      attendeeIds: [],
      conference: false,
      meetUrl: '',
      location: '',
      description: '',
      visibility: 'default',
      busy: true,
      reminder: '',
    };
  }

  const startDay = toDayKey(new Date(event.start));
  // No dia inteiro o fim é exclusivo: 4/12 00:00 → 5/12 00:00 mostra só o dia 4.
  const endAt = new Date(event.end);
  const lastDay = event.allDay ? new Date(endAt.getTime() - DAY_MS) : endAt;

  return {
    title: event.title,
    day: startDay,
    endDay: toDayKey(lastDay),
    start: minutesLabel(minutesOfDay(event.start, startDay)),
    end: minutesLabel(minutesOfDay(event.end, startDay)),
    allDay: event.allDay,
    recurrence: event.recurrence ?? '',
    attendeeIds: event.attendeeIds.map((id) => String(id)),
    conference: event.conference,
    meetUrl: event.meetUrl ?? '',
    location: event.location ?? '',
    description: event.description ?? '',
    visibility: event.visibility,
    busy: event.busy,
    reminder: event.reminderMinutes === null ? '' : String(event.reminderMinutes),
  };
}

/** "2026-10-28" + "09:30" no fuso de quem usa. */
export function isoOf(day: string, time: string): string {
  return new Date(`${day}T${time}:00`).toISOString();
}

/** Mensagem do primeiro problema do rascunho; null quando pode salvar. */
export function draftError(draft: EventDraft): string | null {
  if (draft.title.trim() === '') {
    return 'Dê um título ao evento.';
  }

  if (draft.allDay) {
    return draft.endDay < draft.day ? 'O último dia não pode ser antes do primeiro.' : null;
  }

  return draft.end <= draft.start ? 'O fim precisa ser depois do início.' : null;
}

/** Rascunho no formato do contrato; serve para criar e para editar. */
export function bodyOf(draft: EventDraft): CreateEventInput {
  const allDayEnd = new Date(`${draft.endDay}T00:00:00`);

  allDayEnd.setDate(allDayEnd.getDate() + 1);

  return {
    title: draft.title.trim(),
    start: draft.allDay ? isoOf(draft.day, '00:00') : isoOf(draft.day, draft.start),
    end: draft.allDay ? allDayEnd.toISOString() : isoOf(draft.day, draft.end),
    allDay: draft.allDay,
    attendeeIds: draft.attendeeIds,
    recurrence: draft.recurrence === '' ? null : draft.recurrence,
    conference: draft.conference,
    meetUrl: draft.meetUrl.trim() === '' ? null : draft.meetUrl.trim(),
    location: draft.location.trim(),
    description: draft.description,
    visibility: draft.visibility,
    busy: draft.busy,
    reminderMinutes: draft.reminder === '' ? null : Number(draft.reminder),
  };
}

/** Rótulo da repetição, inclusive de um RRULE que não veio da lista. */
export function recurrenceLabel(value: string): string {
  return RECURRENCE_OPTIONS.find((option) => option.value === value)?.label ?? 'Personalizada';
}
