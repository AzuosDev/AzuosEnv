import { describe, expect, it } from 'vitest';
import type { CalendarEvent, Task, TimeEntry } from '@/api/types';
import {
  axisHours,
  buildDayLine,
  dayRange,
  pointPct,
  windowOf,
  type DayWindow,
} from './day-line-model';

const DAY = new Date(2026, 10, 30);

function at(hour: number, minute = 0): string {
  return new Date(2026, 10, 30, hour, minute).toISOString();
}

function event(id: string, from: number, to: number, allDay = false): CalendarEvent {
  return {
    id,
    title: `Evento ${id}`,
    start: at(from),
    end: at(to),
    allDay,
  } as unknown as CalendarEvent;
}

function due(id: string, hour: number): Task {
  return {
    id,
    customId: id.toUpperCase(),
    name: `Tarefa ${id}`,
    dueAt: at(hour),
  } as unknown as Task;
}

function entry(id: string, from: number, to: number | null): TimeEntry {
  return { id, start: at(from), end: to === null ? null : at(to) } as unknown as TimeEntry;
}

const WINDOW: DayWindow = { startHour: 8, endHour: 20 };

describe('windowOf', () => {
  it('mantém a janela padrão quando o dia cabe nela', () => {
    expect(windowOf([9, 12, 17.5])).toEqual({ startHour: 8, endHour: 20 });
  });

  it('abre para fora quando algo cai antes ou depois', () => {
    expect(windowOf([6.5, 22.25])).toEqual({ startHour: 6, endHour: 23 });
  });

  it('não passa dos limites do dia', () => {
    expect(windowOf([0, 24])).toEqual({ startHour: 0, endHour: 24 });
  });
});

describe('pointPct', () => {
  it('põe o meio da janela em 50%', () => {
    expect(pointPct(14, WINDOW)).toBe(50);
  });

  it('devolve null fora da janela', () => {
    expect(pointPct(7, WINDOW)).toBeNull();
    expect(pointPct(21, WINDOW)).toBeNull();
  });
});

describe('axisHours', () => {
  it('marca de 2 em 2 numa janela de 12 horas', () => {
    expect(axisHours(WINDOW)).toEqual([8, 10, 12, 14, 16, 18, 20]);
  });

  it('marca de hora em hora quando a janela é curta', () => {
    expect(axisHours({ startHour: 9, endHour: 13 })).toEqual([9, 10, 11, 12, 13]);
  });

  it('sempre fecha no último horário', () => {
    expect(axisHours({ startHour: 8, endHour: 23 }).at(-1)).toBe(23);
  });
});

describe('buildDayLine', () => {
  const now = new Date(2026, 10, 30, 14, 0);

  it('posiciona compromisso, prazo e tempo na mesma régua', () => {
    const line = buildDayLine({
      day: DAY,
      now,
      events: [event('e1', 9, 10)],
      dueTasks: [due('t1', 17)],
      entries: [entry('x1', 9, 11)],
    });

    expect(line.window).toEqual({ startHour: 8, endHour: 20 });
    expect(line.events[0]?.leftPct).toBeCloseTo((1 / 12) * 100);
    expect(line.events[0]?.widthPct).toBeCloseTo((1 / 12) * 100);
    expect(line.due[0]?.leftPct).toBeCloseTo((9 / 12) * 100);
    expect(line.tracked[0]?.widthPct).toBeCloseTo((2 / 12) * 100);
    expect(line.nowPct).toBeCloseTo(50);
  });

  it('soma as horas do dia e marca o lançamento aberto', () => {
    const line = buildDayLine({
      day: DAY,
      now,
      events: [],
      dueTasks: [],
      entries: [entry('x1', 9, 11), entry('x2', 13, null)],
    });

    expect(line.trackedMinutes).toBe(120 + 60);
    expect(line.tracked[1]?.live).toBe(true);
  });

  it('marca o prazo já vencido com o tom de atraso', () => {
    const line = buildDayLine({
      day: DAY,
      now,
      events: [],
      dueTasks: [due('t1', 10), due('t2', 18)],
      entries: [],
    });

    expect(line.due[0]?.overdue).toBe(true);
    expect(line.due[1]?.overdue).toBe(false);
  });

  it('separa o compromisso de dia inteiro, que não tem lugar na régua', () => {
    const line = buildDayLine({
      day: DAY,
      now,
      events: [event('e1', 0, 23, true)],
      dueTasks: [],
      entries: [],
    });

    expect(line.events).toHaveLength(0);
    expect(line.allDay).toHaveLength(1);
  });

  it('ignora o que é de outro dia', () => {
    const other = {
      id: 'e9',
      title: 'Amanhã',
      start: new Date(2026, 11, 1, 10).toISOString(),
      end: new Date(2026, 11, 1, 11).toISOString(),
      allDay: false,
    } as unknown as CalendarEvent;
    const line = buildDayLine({ day: DAY, now, events: [other], dueTasks: [], entries: [] });

    expect(line.events).toHaveLength(0);
    expect(line.empty).toBe(true);
  });

  it('alarga a janela para caber a reunião das sete da manhã', () => {
    const line = buildDayLine({
      day: DAY,
      now,
      events: [event('e1', 7, 8)],
      dueTasks: [],
      entries: [],
    });

    expect(line.window.startHour).toBe(7);
    expect(line.events[0]?.leftPct).toBe(0);
  });
});

describe('dayRange', () => {
  it('cobre o dia inteiro local', () => {
    const { from, to } = dayRange(DAY);

    expect(new Date(from).getHours()).toBe(0);
    expect(new Date(to).getDate()).toBe(30);
    expect(new Date(to).getTime() - new Date(from).getTime()).toBe(24 * 3_600_000 - 1);
  });
});
