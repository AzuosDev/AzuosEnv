import { Link } from '@tanstack/react-router';
import { CalendarClock, Check, CircleCheck, Play, Square } from 'lucide-react';
import type { EffectiveStatus, Task, UpdateTaskInput } from '@/api/types';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { DUE_TONE_CLASS, dueTone, formatDue, formatDueLong } from '@/features/tasks/task-fields';
import type { HomeGroup } from '../home-model';
import { Panel } from './panel';

export interface TodayPanelProps {
  wsId: string;
  groups: HomeGroup[];
  loading: boolean;
  /** Statuses efetivos por List; sem eles o círculo de concluir fica inerte. */
  statusesByList: Map<string, EffectiveStatus[]>;
  listNames: Map<string, string>;
  runningTaskId: string | null;
  hidden: number;
  onPatch: (task: Task, body: UpdateTaskInput) => void;
  onToggleTimer: (task: Task) => void;
}

/** Primeiro status do grupo "done" da List; é ele que o círculo aplica. */
function doneStatus(statuses: EffectiveStatus[]): EffectiveStatus | undefined {
  return statuses.find((status) => status.group === 'done');
}

interface RowProps {
  wsId: string;
  task: Task;
  statuses: EffectiveStatus[];
  listName: string | undefined;
  running: boolean;
  onPatch: TodayPanelProps['onPatch'];
  onToggleTimer: TodayPanelProps['onToggleTimer'];
}

function TaskRow({ wsId, task, statuses, listName, running, onPatch, onToggleTimer }: RowProps) {
  const done = doneStatus(statuses);
  const tone = dueTone(task.dueAt);

  return (
    <li
      className={cn(
        'group grid min-h-11 grid-cols-[20px_minmax(0,1fr)_auto_auto] items-center gap-3 border-t border-line px-4 py-1.5 transition-colors hover:bg-surface-2 md:min-h-10 md:grid-cols-[20px_64px_minmax(0,1fr)_minmax(0,150px)_84px_auto]',
        running && 'bg-surface-2',
      )}
    >
      <button
        type="button"
        disabled={!done}
        aria-label={`Concluir ${task.customId} ${task.name}`}
        className="flex h-5 w-5 items-center justify-center rounded-full border-[1.5px] border-line text-transparent transition-colors enabled:hover:border-success enabled:hover:text-success disabled:opacity-50"
        onClick={() => {
          if (done) {
            onPatch(task, { statusId: done.id });
          }
        }}
      >
        <Check className="h-3 w-3" aria-hidden="true" />
      </button>

      <span className="hidden text-[11.5px] font-semibold tabular-nums text-muted md:block">
        {task.customId}
      </span>

      <Link
        to="/w/$wsId/t/$customId"
        params={{ wsId, customId: task.customId }}
        className="min-w-0 truncate text-[13.5px] text-ink underline-offset-4 hover:underline"
      >
        {task.name}
      </Link>

      <span className="hidden min-w-0 truncate text-[12px] text-muted xl:block">
        {listName ?? ''}
      </span>

      <span
        className={cn(
          'shrink-0 text-right text-[12px] font-semibold tabular-nums',
          DUE_TONE_CLASS[tone],
        )}
        title={formatDueLong(task.dueAt)}
      >
        {formatDue(task.dueAt, task.dueHasTime)}
      </span>

      <button
        type="button"
        aria-label={
          running
            ? `Parar o cronômetro de ${task.customId}`
            : `Iniciar o cronômetro em ${task.customId}`
        }
        className={cn(
          'flex h-9 w-9 items-center justify-center rounded-lg border border-line text-muted transition-opacity hover:border-accent hover:text-accent md:h-7 md:w-7',
          running
            ? 'border-accent text-accent opacity-100'
            : 'opacity-100 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100',
        )}
        onClick={() => {
          onToggleTimer(task);
        }}
      >
        {running ? (
          <Square className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </button>
    </li>
  );
}

/**
 * "Hoje": o que venceu, o que vence hoje e o que está no cronômetro. A ação
 * mora na própria linha — concluir, abrir e marcar tempo sem sair da Home.
 */
export function TodayPanel({
  wsId,
  groups,
  loading,
  statusesByList,
  listNames,
  runningTaskId,
  hidden,
  onPatch,
  onToggleTimer,
}: TodayPanelProps) {
  return (
    <Panel
      title="Hoje"
      icon={<CircleCheck className="h-4 w-4" aria-hidden="true" />}
      action={
        <Link
          to="/w/$wsId/minhas-tarefas"
          params={{ wsId }}
          className="text-[12px] text-muted hover:text-ink"
        >
          Minhas tarefas
        </Link>
      }
    >
      {loading ? (
        <div className="flex flex-col gap-2 p-3">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : groups.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] text-muted">
          Nada vencendo hoje nem atrasado. Abra uma List para puxar o próximo trabalho.
        </p>
      ) : (
        groups.map((group) => (
          <div key={group.key}>
            <p
              className={cn(
                'flex items-center gap-2 px-4 pb-1 pt-2.5 text-[11px] font-bold uppercase tracking-[0.09em]',
                group.tone,
              )}
            >
              {group.label}
              <span className="font-semibold normal-case tracking-normal tabular-nums opacity-80">
                {group.items.length}
              </span>
            </p>
            <ul className="flex flex-col">
              {group.items.map((task) => (
                <TaskRow
                  key={task.id}
                  wsId={wsId}
                  task={task}
                  statuses={statusesByList.get(task.listId) ?? []}
                  listName={listNames.get(task.listId)}
                  running={task.id === runningTaskId}
                  onPatch={onPatch}
                  onToggleTimer={onToggleTimer}
                />
              ))}
            </ul>
          </div>
        ))
      )}

      {hidden > 0 ? (
        <div className="border-t border-line px-4 py-2">
          <Link
            to="/w/$wsId/minhas-tarefas"
            params={{ wsId }}
            className="text-[12.5px] text-muted hover:text-ink"
          >
            Mais {hidden} no dia
          </Link>
        </div>
      ) : null}
    </Panel>
  );
}

export interface NextPanelProps {
  wsId: string;
  tasks: Task[];
  loading: boolean;
  statusesByList: Map<string, EffectiveStatus[]>;
  listNames: Map<string, string>;
  hidden: number;
  onPatch: (task: Task, body: UpdateTaskInput) => void;
  onToggleTimer: (task: Task) => void;
}

/**
 * "A seguir": o que vence nos próximos sete dias. "Hoje" responde o que é
 * agora e parava aí — sem isto a pessoa sai da Home sem saber se amanhã está
 * tranquilo. Vem do bucket next7 do mesmo my-tasks, sem consulta nova.
 */
export function NextPanel({
  wsId,
  tasks,
  loading,
  statusesByList,
  listNames,
  hidden,
  onPatch,
  onToggleTimer,
}: NextPanelProps) {
  if (!loading && tasks.length === 0) {
    return null;
  }

  return (
    <Panel
      title="A seguir"
      icon={<CalendarClock className="h-4 w-4" aria-hidden="true" />}
      meta="próximos 7 dias"
    >
      {loading ? (
        <div className="flex flex-col gap-2 p-3">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : (
        <ul className="flex flex-col">
          {tasks.map((task) => (
            <TaskRow
              key={task.id}
              wsId={wsId}
              task={task}
              statuses={statusesByList.get(task.listId) ?? []}
              listName={listNames.get(task.listId)}
              running={false}
              onPatch={onPatch}
              onToggleTimer={onToggleTimer}
            />
          ))}
        </ul>
      )}

      {hidden > 0 ? (
        <div className="border-t border-line px-4 py-2">
          <Link
            to="/w/$wsId/minhas-tarefas"
            params={{ wsId }}
            className="text-[12.5px] text-muted hover:text-ink"
          >
            Mais {hidden} nos próximos 7 dias
          </Link>
        </div>
      ) : null}
    </Panel>
  );
}
