import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronDown, ChevronUp, ListTree, Plus } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '@/api/errors';
import { queryKeys } from '@/api/keys';
import type { EffectiveStatus, Task, WorkspaceMemberItem } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { StatusPill } from '@/components/ui/status-pill';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { createTask, moveTask, subtasksQuery, updateTask } from '../api';
import { DUE_TONE_CLASS, dueTone, formatDue, statusTone } from '../task-fields';
import { AssigneeStack } from './assignee-stack';
import { AssigneesPicker, DuePicker, StatusPicker } from './task-pickers';

export interface SubtasksSectionProps {
  wsId: string;
  /** Tarefa pai: a subtarefa nasce na mesma List dela. */
  parentId: string;
  parentCustomId: string;
  listId: string;
  statuses: EffectiveStatus[];
  members: WorkspaceMemberItem[];
  /** Falso quando a tarefa já está na profundidade máxima de subtarefas. */
  canCreate: boolean;
  onChanged: () => void;
}

/** Para onde a subtarefa vai quando sobe ou desce uma casa. */
export function neighbours(
  items: Task[],
  id: string,
  direction: -1 | 1,
): { previousId?: string; nextId?: string } | null {
  const index = items.findIndex((item) => item.id === id);
  const target = index + direction;

  if (index < 0 || target < 0 || target >= items.length) {
    return null;
  }

  if (direction === -1) {
    const before = items[target - 1]?.id;

    return { ...(before ? { previousId: before } : {}), nextId: items[target]?.id ?? '' };
  }

  const after = items[target + 1]?.id;

  return { previousId: items[target]?.id ?? '', ...(after ? { nextId: after } : {}) };
}

/**
 * Subtarefas diretas: status, responsáveis e prazo em cada linha, criação
 * inline, reordenação e link para abrir a subtarefa no painel.
 *
 * A linha é de duas alturas: abaixo de 768 px o nome fica em cima e os campos
 * embaixo (alvo de toque de 44 px); de 768 px para cima tudo cabe numa linha,
 * com o nome truncando para os campos nunca escorregarem para baixo.
 */
export function SubtasksSection({
  wsId,
  parentId,
  parentCustomId,
  listId,
  statuses,
  members,
  canCreate,
  onChanged,
}: SubtasksSectionProps) {
  const queryClient = useQueryClient();
  const subtasks = useQuery(subtasksQuery(wsId, parentCustomId));
  const [draft, setDraft] = useState('');
  const items = subtasks.data ?? [];

  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.subtasks(wsId, parentCustomId) });
    onChanged();
  };

  const onError = (error: unknown): void => {
    toast.error(errorMessage(error));
  };

  const create = useMutation({
    mutationFn: (name: string) => createTask(wsId, listId, { name, parentTaskId: parentId }),
    onSuccess: () => {
      setDraft('');
      refresh();
    },
    onError,
  });

  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Parameters<typeof updateTask>[2] }) =>
      updateTask(wsId, id, body),
    onSuccess: refresh,
    onError,
  });

  const reorder = useMutation({
    mutationFn: ({ id, direction }: { id: string; direction: -1 | 1 }) => {
      const plan = neighbours(items, id, direction);

      if (!plan) {
        return Promise.resolve(null);
      }

      return moveTask(wsId, id, { listId, ...plan });
    },
    onSuccess: refresh,
    onError,
  });

  const done = items.filter(
    (item) => item.statusGroup === 'done' || item.statusGroup === 'closed',
  ).length;

  return (
    <section aria-labelledby="task-subtasks-heading" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 id="task-subtasks-heading" className="text-[12.5px] font-semibold text-muted">
          Subtarefas
        </h2>
        {items.length > 0 ? (
          <span className="text-[12px] tabular-nums text-muted">
            {done} de {items.length}
          </span>
        ) : null}
      </div>

      {subtasks.isPending ? <Spinner label="Carregando as subtarefas" /> : null}

      <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {items.length === 0 && !subtasks.isPending ? (
          <li className="px-3 py-2.5 text-[12.5px] text-muted">Nenhuma subtarefa ainda.</li>
        ) : null}

        {items.map((item, index) => {
          const status = statuses.find((option) => option.id === item.statusId);
          const closed = item.statusGroup === 'done' || item.statusGroup === 'closed';

          return (
            <li
              key={item.id}
              className="flex flex-col gap-1 px-2 py-1.5 hover:bg-surface-2 md:min-h-11 md:flex-row md:items-center md:gap-2"
            >
              <div className="flex min-w-0 items-center gap-2 md:flex-1">
                <StatusPicker
                  statuses={statuses}
                  value={item.statusId}
                  onSelect={(statusId) => {
                    patch.mutate({ id: item.id, body: { statusId } });
                  }}
                >
                  <button
                    type="button"
                    aria-label={`Status de ${item.name}`}
                    title={status?.name ?? 'Status'}
                    className="flex min-h-11 shrink-0 items-center md:min-h-8"
                  >
                    <StatusPill
                      tone={statusTone(item.statusGroup, status?.color)}
                      className="max-w-[7.5rem]"
                    >
                      <span className="truncate">{status?.name ?? 'Status'}</span>
                    </StatusPill>
                  </button>
                </StatusPicker>

                <Link
                  to="/w/$wsId/t/$customId"
                  params={{ wsId, customId: item.customId }}
                  title={`${item.customId} — ${item.name}`}
                  className={cn(
                    'flex min-h-11 min-w-0 flex-1 items-center gap-1.5 text-[13px] text-ink hover:underline md:min-h-8',
                    closed && 'text-muted line-through decoration-line',
                  )}
                >
                  <span className="truncate">{item.name}</span>
                  {item.subtaskCount > 0 ? (
                    <span className="flex shrink-0 items-center gap-0.5 text-[11px] tabular-nums text-muted">
                      <ListTree className="h-3 w-3" aria-hidden="true" />
                      {item.subtaskDoneCount}/{item.subtaskCount}
                      <span className="sr-only">subtarefas concluídas</span>
                    </span>
                  ) : null}
                </Link>
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
                <AssigneesPicker
                  members={members}
                  value={item.assigneeIds}
                  align="end"
                  onChange={(assigneeIds) => {
                    patch.mutate({ id: item.id, body: { assigneeIds } });
                  }}
                >
                  <button
                    type="button"
                    aria-label={`Responsáveis de ${item.name}`}
                    className="flex min-h-11 shrink-0 items-center rounded-lg px-1 hover:bg-surface md:min-h-8"
                  >
                    <AssigneeStack ids={item.assigneeIds} members={members} max={2} compact />
                  </button>
                </AssigneesPicker>

                <DuePicker
                  value={item.dueAt}
                  align="end"
                  onChange={(dueAt) => {
                    patch.mutate({ id: item.id, body: { dueAt } });
                  }}
                >
                  <button
                    type="button"
                    className={cn(
                      'min-h-11 shrink-0 whitespace-nowrap rounded-lg px-1.5 text-[12.5px] hover:bg-surface md:min-h-8',
                      DUE_TONE_CLASS[dueTone(item.dueAt)],
                    )}
                  >
                    {formatDue(item.dueAt, item.dueHasTime)}
                    <span className="sr-only">{`— prazo de ${item.name}`}</span>
                  </button>
                </DuePicker>

                <span className="ml-auto flex shrink-0 md:ml-0">
                  <Button
                    variant="nav"
                    size="icon"
                    aria-label={`Mover ${item.name} para cima`}
                    disabled={index === 0 || reorder.isPending}
                    className="h-11 w-11 md:h-8 md:w-8"
                    onClick={() => {
                      reorder.mutate({ id: item.id, direction: -1 });
                    }}
                  >
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="nav"
                    size="icon"
                    aria-label={`Mover ${item.name} para baixo`}
                    disabled={index === items.length - 1 || reorder.isPending}
                    className="h-11 w-11 md:h-8 md:w-8"
                    onClick={() => {
                      reorder.mutate({ id: item.id, direction: 1 });
                    }}
                  >
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </span>
              </div>
            </li>
          );
        })}
      </ul>

      {canCreate ? (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();

            const name = draft.trim();

            if (name !== '') {
              create.mutate(name);
            }
          }}
        >
          <Input
            aria-label="Nova subtarefa"
            placeholder="Nova subtarefa"
            value={draft}
            className="h-11 md:h-10"
            onChange={(event) => {
              setDraft(event.target.value);
            }}
          />
          <Button
            type="submit"
            size="icon"
            aria-label="Criar subtarefa"
            className="h-11 w-11 md:h-10 md:w-10"
            disabled={draft.trim() === '' || create.isPending}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </Button>
        </form>
      ) : (
        <p className="text-[12px] text-muted">
          Esta subtarefa já está no nível mais profundo; crie as próximas na tarefa pai.
        </p>
      )}
    </section>
  );
}
