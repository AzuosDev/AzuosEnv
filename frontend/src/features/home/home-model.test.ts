import { describe, expect, it } from 'vitest';
import type { MyTasksSections, Task } from '@/api/types';
import {
  greeting,
  groupListIds,
  hiddenCount,
  homeCounts,
  homeGroups,
  nextHidden,
  nextTasks,
  todayLabel,
} from './home-model';

function task(id: string, listId = 'l1'): Task {
  return { id, listId, name: id, customId: id.toUpperCase() } as unknown as Task;
}

function sections(partial: Partial<MyTasksSections>): MyTasksSections {
  return { overdue: [], today: [], next7: [], later: [], noDate: [], ...partial };
}

describe('greeting', () => {
  it('troca a saudação pela hora local', () => {
    expect(greeting(new Date(2026, 10, 30, 8, 0))).toBe('Bom dia');
    expect(greeting(new Date(2026, 10, 30, 14, 5))).toBe('Boa tarde');
    expect(greeting(new Date(2026, 10, 30, 21, 0))).toBe('Boa noite');
  });
});

describe('todayLabel', () => {
  it('escreve o dia com a inicial maiúscula', () => {
    expect(todayLabel(new Date(2026, 10, 30))).toBe('Segunda-feira, 30 de novembro');
  });
});

describe('homeCounts', () => {
  it('soma as duas abas do inbox e marca o cronômetro', () => {
    const counts = homeCounts(
      sections({ overdue: [task('a')], today: [task('b'), task('c')] }),
      { primary: 2, other: 1, later: 0, cleared: 0, unread: 3 },
      true,
    );

    expect(counts).toEqual({ overdue: 1, today: 2, inbox: 3, running: 1 });
  });

  it('não quebra sem dado nenhum', () => {
    expect(homeCounts(undefined, undefined, false)).toEqual({
      overdue: 0,
      today: 0,
      inbox: 0,
      running: 0,
    });
  });
});

describe('homeGroups', () => {
  it('só traz atraso, hoje e o cronômetro, nessa ordem', () => {
    const groups = homeGroups(
      sections({
        overdue: [task('a')],
        today: [task('b')],
        next7: [task('c')],
      }),
      null,
    );

    expect(groups.map((group) => group.key)).toEqual(['overdue', 'today']);
  });

  it('tira a tarefa do cronômetro das outras seções para não repetir', () => {
    const groups = homeGroups(sections({ overdue: [task('a')], today: [task('b')] }), 'a');

    expect(groups.map((group) => group.key)).toEqual(['today', 'running']);
    expect(groups[1]?.items[0]?.id).toBe('a');
  });

  it('acha o cronômetro mesmo fora do recorte do dia', () => {
    const groups = homeGroups(sections({ later: [task('z')] }), 'z');

    expect(groups).toHaveLength(1);
    expect(groups[0]?.key).toBe('running');
  });

  it('respeita o teto de linhas, do mais urgente para o menos', () => {
    const groups = homeGroups(
      sections({ overdue: [task('a'), task('b')], today: [task('c'), task('d')] }),
      null,
      3,
    );

    expect(groups[0]?.items).toHaveLength(2);
    expect(groups[1]?.items).toHaveLength(1);
  });

  it('some com a seção vazia', () => {
    expect(homeGroups(sections({}), null)).toEqual([]);
  });
});

describe('hiddenCount', () => {
  it('conta o que ficou de fora do teto', () => {
    const data = sections({ overdue: [task('a'), task('b')], today: [task('c'), task('d')] });
    const groups = homeGroups(data, null, 3);

    expect(hiddenCount(data, groups, null)).toBe(1);
  });

  it('é zero quando tudo coube', () => {
    const data = sections({ today: [task('a')] });

    expect(hiddenCount(data, homeGroups(data, null), null)).toBe(0);
  });
});

describe('groupListIds', () => {
  it('não repete a mesma List', () => {
    const data = sections({
      overdue: [task('a', 'l1')],
      today: [task('b', 'l1'), task('c', 'l2')],
    });

    expect(groupListIds(homeGroups(data, null))).toEqual(['l1', 'l2']);
  });
});

describe('nextTasks e nextHidden', () => {
  it('traz os próximos sete dias e conta o que sobrou', () => {
    const data = sections({ next7: [task('a'), task('b'), task('c')] });
    const shown = nextTasks(data, null, 2);

    expect(shown.map((item) => item.id)).toEqual(['a', 'b']);
    expect(nextHidden(data, shown, null)).toBe(1);
  });

  it('tira a tarefa do cronômetro, que já aparece em Hoje', () => {
    const data = sections({ next7: [task('a'), task('b')] });
    const shown = nextTasks(data, 'a');

    expect(shown.map((item) => item.id)).toEqual(['b']);
    expect(nextHidden(data, shown, 'a')).toBe(0);
  });

  it('sem next7 não devolve nada', () => {
    expect(nextTasks(sections({}), null)).toEqual([]);
  });
});

describe('groupListIds com as tarefas de "A seguir"', () => {
  it('junta as Lists dos dois blocos sem repetir', () => {
    const data = sections({ today: [task('a', 'l1')], next7: [task('b', 'l2'), task('c', 'l1')] });

    expect(groupListIds(homeGroups(data, null), nextTasks(data, null))).toEqual(['l1', 'l2']);
  });
});
