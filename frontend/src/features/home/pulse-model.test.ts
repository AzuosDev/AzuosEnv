import { describe, expect, it } from 'vitest';
import type { WaConversationItem, WorkloadResult } from '@/api/types';
import { formatWait, loadRows, queueSummary } from './pulse-model';

function workload(
  members: { userId: string; name: string; total: number; capacity: number }[],
): WorkloadResult {
  return {
    from: '2026-11-30',
    to: '2026-12-06',
    metric: 'hours',
    timezone: 'America/Sao_Paulo',
    days: [],
    members: members.map((member) => ({ ...member, capacityPerDay: 8, byDay: {} })),
  } as unknown as WorkloadResult;
}

function conversation(id: string, minutesAgo: number, priority = 'normal'): WaConversationItem {
  return {
    id,
    priority,
    lastInboundAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
    lastMessageAt: null,
  } as unknown as WaConversationItem;
}

describe('loadRows', () => {
  it('ordena da pessoa mais apertada para a mais folgada', () => {
    const rows = loadRows(
      workload([
        { userId: '1', name: 'Ana', total: 20, capacity: 40 },
        { userId: '2', name: 'Caio', total: 46, capacity: 40 },
      ]),
    );

    expect(rows.map((row) => row.name)).toEqual(['Caio', 'Ana']);
  });

  it('marca quem passou da capacidade e quem está ocioso', () => {
    const rows = loadRows(
      workload([
        { userId: '1', name: 'Acima', total: 46, capacity: 40 },
        { userId: '2', name: 'Normal', total: 30, capacity: 40 },
        { userId: '3', name: 'Ocioso', total: 4, capacity: 40 },
      ]),
    );

    expect(rows.map((row) => row.tone)).toEqual(['over', 'ok', 'low']);
  });

  it('não divide por zero quando a capacidade não foi configurada', () => {
    const rows = loadRows(workload([{ userId: '1', name: 'Sem', total: 10, capacity: 0 }]));

    expect(rows[0]?.ratio).toBe(0);
  });

  it('devolve lista vazia sem dado', () => {
    expect(loadRows(undefined)).toEqual([]);
  });
});

describe('queueSummary', () => {
  it('conta a fila, a prioridade e a espera mais longa', () => {
    const now = new Date();
    const summary = queueSummary(
      [conversation('a', 7), conversation('b', 2, 'urgent'), conversation('c', 21)],
      now,
    );

    expect(summary).toEqual({ waiting: 3, urgent: 1, oldestMinutes: 21 });
  });

  it('fila vazia não tem espera', () => {
    expect(queueSummary([])).toEqual({ waiting: 0, urgent: 0, oldestMinutes: null });
  });
});

describe('formatWait', () => {
  it('fala a mesma língua do resto do app e marca a fila vazia', () => {
    expect(formatWait(7)).toBe('7min');
    expect(formatWait(65)).toBe('1h 5min');
    expect(formatWait(null)).toBe('—');
  });
});
