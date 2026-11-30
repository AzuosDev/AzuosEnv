import type { DueBucket, InboxCounts, MyTasksSections, Task } from '@/api/types';

/** Quantas tarefas a coluna "Hoje" mostra antes de mandar para Minhas tarefas. */
export const TODAY_LIMIT = 8;

/** Saudação pela hora local de quem abriu. */
export function greeting(now: Date): string {
  const hour = now.getHours();

  if (hour < 12) {
    return 'Bom dia';
  }

  return hour < 18 ? 'Boa tarde' : 'Boa noite';
}

/** "Segunda, 30 de novembro", com a inicial maiúscula do dia da semana. */
export function todayLabel(now: Date): string {
  const text = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(now);
  const [weekday = '', ...rest] = text.split(', ');
  const capitalized = weekday.charAt(0).toUpperCase() + weekday.slice(1);

  return [capitalized, ...rest].join(', ');
}

export interface HomeCounts {
  overdue: number;
  today: number;
  inbox: number;
  running: number;
}

/** Os quatro números da abertura; cada um é um atalho para a tela de origem. */
export function homeCounts(
  sections: MyTasksSections | undefined,
  inbox: InboxCounts | undefined,
  hasTimer: boolean,
): HomeCounts {
  return {
    overdue: sections?.overdue.length ?? 0,
    today: sections?.today.length ?? 0,
    inbox: (inbox?.primary ?? 0) + (inbox?.other ?? 0),
    running: hasTimer ? 1 : 0,
  };
}

export type HomeGroupKey = Extract<DueBucket, 'overdue' | 'today'> | 'running';

export interface HomeGroup {
  key: HomeGroupKey;
  label: string;
  /** Classe de cor do título; só atraso pede alarme. */
  tone: string;
  items: Task[];
}

/**
 * O que entra em "Hoje": o que venceu, o que vence hoje e a tarefa do
 * cronômetro, que sai das outras duas para não aparecer duas vezes. O recorte
 * é o do dia, não a lista inteira: a Home é partida, não backlog.
 */
export function homeGroups(
  sections: MyTasksSections | undefined,
  runningTaskId: string | null,
  limit = TODAY_LIMIT,
): HomeGroup[] {
  const overdue = sections?.overdue ?? [];
  const today = sections?.today ?? [];
  const pool = [...overdue, ...today];
  const running = runningTaskId
    ? (pool.find((task) => task.id === runningTaskId) ??
      sections?.next7.find((task) => task.id === runningTaskId) ??
      sections?.later.find((task) => task.id === runningTaskId) ??
      sections?.noDate.find((task) => task.id === runningTaskId) ??
      null)
    : null;

  const keep = (items: Task[]): Task[] => items.filter((task) => task.id !== running?.id);
  let left = limit;
  const take = (items: Task[]): Task[] => {
    const slice = items.slice(0, Math.max(left, 0));

    left -= slice.length;

    return slice;
  };

  const groups: HomeGroup[] = [
    { key: 'overdue', label: 'Atrasadas', tone: 'text-danger', items: take(keep(overdue)) },
    { key: 'today', label: 'Para hoje', tone: 'text-ink', items: take(keep(today)) },
    {
      key: 'running',
      label: 'Em andamento',
      tone: 'text-accent',
      items: running ? [running] : [],
    },
  ];

  return groups.filter((group) => group.items.length > 0);
}

/** Quantas linhas "A seguir" mostra antes de mandar para Minhas tarefas. */
export const NEXT_LIMIT = 6;

/**
 * O que vence nos próximos sete dias. Vem do mesmo `my-tasks` que alimenta o
 * "Hoje" (o bucket next7 já chega na resposta), então não custa consulta
 * nenhuma. A tarefa do cronômetro sai: ela já aparece em "Hoje".
 */
export function nextTasks(
  sections: MyTasksSections | undefined,
  runningTaskId: string | null,
  limit = NEXT_LIMIT,
): Task[] {
  return (sections?.next7 ?? [])
    .filter((task) => task.id !== runningTaskId)
    .slice(0, Math.max(limit, 0));
}

/** Quantas dos próximos sete dias ficaram de fora do recorte. */
export function nextHidden(
  sections: MyTasksSections | undefined,
  shown: Task[],
  runningTaskId: string | null,
): number {
  const total = (sections?.next7 ?? []).filter((task) => task.id !== runningTaskId).length;

  return Math.max(total - shown.length, 0);
}

/** Quantas tarefas do dia ficaram de fora do recorte da Home. */
export function hiddenCount(
  sections: MyTasksSections | undefined,
  groups: HomeGroup[],
  runningTaskId: string | null,
): number {
  const total =
    (sections?.overdue.length ?? 0) +
    (sections?.today.length ?? 0) +
    (runningTaskId &&
    !sections?.overdue.some((task) => task.id === runningTaskId) &&
    !sections?.today.some((task) => task.id === runningTaskId)
      ? 1
      : 0);
  const shown = groups.reduce((sum, group) => sum + group.items.length, 0);

  return Math.max(total - shown, 0);
}

/** Ids únicos das Lists das tarefas mostradas; é delas que vêm os statuses. */
export function groupListIds(groups: HomeGroup[], extra: Task[] = []): string[] {
  const ids = new Set<string>();

  for (const group of groups) {
    for (const task of group.items) {
      ids.add(task.listId);
    }
  }

  for (const task of extra) {
    ids.add(task.listId);
  }

  return [...ids];
}
