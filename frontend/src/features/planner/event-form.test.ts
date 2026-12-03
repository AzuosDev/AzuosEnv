import { describe, expect, it } from 'vitest';
import type { CalendarEvent } from '@/api/types';
import { bodyOf, draftError, draftOf, recurrenceLabel } from './event-form';

function event(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: 'e1',
    workspaceId: 'w1',
    userId: 'u1',
    title: 'Reunião com a Cênio',
    start: new Date('2026-12-04T09:00:00').toISOString(),
    end: new Date('2026-12-04T10:00:00').toISOString(),
    allDay: false,
    attendeeIds: ['u2'],
    taskId: null,
    meetUrl: 'https://meet.google.com/abc-defg-hij',
    conference: true,
    location: 'Sala 2',
    description: 'Pauta',
    visibility: 'private',
    busy: false,
    reminderMinutes: 30,
    recurrence: 'FREQ=WEEKLY',
    source: 'local',
    externalId: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  } as CalendarEvent;
}

describe('event-form', () => {
  it('abre o evento com todos os campos da agenda', () => {
    expect(draftOf(event(), '2026-12-01')).toMatchObject({
      title: 'Reunião com a Cênio',
      day: '2026-12-04',
      start: '09:00',
      end: '10:00',
      attendeeIds: ['u2'],
      conference: true,
      location: 'Sala 2',
      description: 'Pauta',
      visibility: 'private',
      busy: false,
      reminder: '30',
      recurrence: 'FREQ=WEEKLY',
    });
  });

  it('evento novo começa no dia sugerido e sem nada preenchido', () => {
    expect(draftOf(null, '2026-12-10')).toMatchObject({
      title: '',
      day: '2026-12-10',
      endDay: '2026-12-10',
      allDay: false,
      visibility: 'default',
      busy: true,
      reminder: '',
    });
  });

  it('dia inteiro mostra o último dia, não a meia-noite seguinte', () => {
    const allDay = event({
      allDay: true,
      start: new Date('2026-12-04T00:00:00').toISOString(),
      end: new Date('2026-12-06T00:00:00').toISOString(),
    });

    expect(draftOf(allDay, '2026-12-01')).toMatchObject({
      day: '2026-12-04',
      endDay: '2026-12-05',
    });
  });

  it('cobra título, fim depois do início e último dia válido', () => {
    const draft = draftOf(null, '2026-12-10');

    expect(draftError(draft)).toMatch(/título/);
    expect(draftError({ ...draft, title: 'Daily' })).toBeNull();
    expect(draftError({ ...draft, title: 'Daily', end: '08:00' })).toMatch(/depois do início/);
    expect(draftError({ ...draft, title: 'Daily', allDay: true, endDay: '2026-12-09' })).toMatch(
      /último dia/,
    );
  });

  it('monta o corpo com o fim exclusivo do dia inteiro e o lembrete em número', () => {
    const draft = {
      ...draftOf(null, '2026-12-10'),
      title: '  Daily  ',
      allDay: true,
      reminder: '15',
    };
    const body = bodyOf(draft);

    expect(body.title).toBe('Daily');
    expect(body.start).toBe(new Date('2026-12-10T00:00:00').toISOString());
    expect(body.end).toBe(new Date('2026-12-11T00:00:00').toISOString());
    expect(body.reminderMinutes).toBe(15);
    expect(body.recurrence).toBeNull();
    expect(body.meetUrl).toBeNull();
  });

  it('nomeia a repetição conhecida e a personalizada', () => {
    expect(recurrenceLabel('FREQ=WEEKLY')).toBe('Toda semana');
    expect(recurrenceLabel('')).toBe('Não se repete');
    expect(recurrenceLabel('FREQ=WEEKLY;BYDAY=MO,WE')).toBe('Personalizada');
  });
});
