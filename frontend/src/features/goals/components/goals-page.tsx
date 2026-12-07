import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { MoreHorizontal, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { errorMessage } from '@/api/errors';
import type { CreateGoalInput, GoalFolder, GoalView, UpdateGoalInput } from '@/api/types';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { useSession } from '@/features/auth/session';
import { ConfirmDialog } from '@/features/settings/components/confirm-dialog';
import { membersQuery, workspaceQuery } from '@/features/settings/api';
import { PageHeader } from '@/features/shell/components/page-header';
import { cn } from '@/lib/utils';
import {
  createGoal,
  createGoalFolder,
  deleteGoal,
  deleteGoalFolder,
  goalFoldersQuery,
  goalsQuery,
  purgeGoal,
  restoreGoal,
  updateGoal,
  updateGoalFolder,
} from '../api';
import { GOAL_TRASH_DAYS, canWriteGoal, groupGoals } from '../goal-model';
import { useGoalActions } from '../hooks/use-goal-actions';
import { GoalCard } from './goal-card';
import { GoalDialog } from './goal-dialog';

const CHIP = 'min-h-11 rounded-full border px-3 text-[13px] md:min-h-9';
const CHIP_ON = 'border-scene-line bg-accent/[0.16] font-semibold text-ink';
const CHIP_OFF = 'border-line text-body hover:bg-surface-2 hover:text-ink';

function FolderDialog({
  open,
  onOpenChange,
  folder,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pasta em edição; ausente cria uma nova. */
  folder: GoalFolder | null;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(folder?.name ?? '');

  useEffect(() => {
    if (open) {
      setName(folder?.name ?? '');
    }
  }, [folder, open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{folder ? 'Renomear pasta' : 'Nova pasta de metas'}</DialogTitle>
        </DialogHeader>

        <form
          className="flex flex-col gap-4"
          onSubmit={(submit) => {
            submit.preventDefault();

            if (name.trim() === '') {
              return;
            }

            onSave(name.trim());
            onOpenChange(false);
          }}
        >
          <div>
            <Label htmlFor="goal-folder-name">Nome</Label>
            <Input
              id="goal-folder-name"
              autoFocus
              value={name}
              placeholder="Metas 2026"
              onChange={(change) => {
                setName(change.target.value);
              }}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="outline" disabled={name.trim() === ''}>
              {folder ? 'Salvar' : 'Criar pasta'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Metas do workspace em pastas, com o progresso de cada uma e os alvos. */
export function GoalsPage({ wsId }: { wsId: string }) {
  const client = useQueryClient();
  const session = useSession();
  const { data: workspace } = useSuspenseQuery(workspaceQuery(wsId));
  const [mine, setMine] = useState(false);
  const [trash, setTrash] = useState(false);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [goalOpen, setGoalOpen] = useState(false);
  const [editing, setEditing] = useState<GoalView | null>(null);
  const [removing, setRemoving] = useState<GoalView | null>(null);
  const [purging, setPurging] = useState<GoalView | null>(null);
  const [folderOpen, setFolderOpen] = useState(false);
  const [folderEditing, setFolderEditing] = useState<GoalFolder | null>(null);
  const [folderRemoving, setFolderRemoving] = useState<GoalFolder | null>(null);
  const folders = useQuery(goalFoldersQuery(wsId));
  const goals = useQuery(
    goalsQuery(wsId, {
      ...(folderId && !trash ? { folderId } : {}),
      ...(mine ? { mine: true } : {}),
      ...(trash ? { deleted: true } : {}),
    }),
  );
  const members = useQuery(membersQuery(wsId));
  const actions = useGoalActions(wsId);

  const refreshFolders = async (): Promise<void> => {
    await client.invalidateQueries({ queryKey: ['workspaces', wsId, 'goal-folders'] });
  };

  const fail = (error: unknown): void => {
    toast.error(errorMessage(error));
  };

  const newFolder = useMutation({
    mutationFn: (name: string) => createGoalFolder(wsId, { name }),
    onSuccess: async (folder: GoalFolder) => {
      await refreshFolders();
      toast.success(`Pasta ${folder.name} criada.`);
    },
    onError: fail,
  });

  const renameFolder = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      updateGoalFolder(wsId, id, { name }),
    onSuccess: async () => {
      await refreshFolders();
      actions.refresh();
      toast.success('Pasta renomeada.');
    },
    onError: fail,
  });

  const removeFolder = useMutation({
    mutationFn: (id: string) => deleteGoalFolder(wsId, id),
    onSuccess: async (_result, id) => {
      if (folderId === id) {
        setFolderId(null);
      }

      await refreshFolders();
      actions.refresh();
      setFolderRemoving(null);
      toast.success('Pasta excluída. As metas dela continuam, fora de pasta.');
    },
    onError: fail,
  });

  const newGoal = useMutation({
    mutationFn: (body: CreateGoalInput) => createGoal(wsId, body),
    onSuccess: () => {
      actions.refresh();
      toast.success('Meta criada.');
    },
    onError: fail,
  });

  const editGoal = useMutation({
    mutationFn: ({ goalId, body }: { goalId: string; body: UpdateGoalInput }) =>
      updateGoal(wsId, goalId, body),
    onSuccess: () => {
      actions.refresh();
    },
    onError: fail,
  });

  const restore = useMutation({
    mutationFn: (goalId: string) => restoreGoal(wsId, goalId),
    onSuccess: (view: GoalView) => {
      actions.refresh();
      toast.success(`${view.goal.name} voltou para as Metas.`);
    },
    onError: fail,
  });

  const removeGoal = useMutation({
    mutationFn: (view: GoalView) => deleteGoal(wsId, view.goal.id),
    onSuccess: (_result, view) => {
      actions.refresh();
      setRemoving(null);
      toast.success(`${view.goal.name} foi para a lixeira.`, {
        action: {
          label: 'Desfazer',
          onClick: () => {
            restore.mutate(view.goal.id);
          },
        },
      });
    },
    onError: fail,
  });

  const purge = useMutation({
    mutationFn: (view: GoalView) => purgeGoal(wsId, view.goal.id),
    onSuccess: () => {
      actions.refresh();
      setPurging(null);
      toast.success('Meta apagada de vez.');
    },
    onError: fail,
  });

  const canWrite = (view: GoalView): boolean =>
    session ? canWriteGoal(view.goal, session.id, workspace.role) : false;
  const items = goals.data ?? [];
  const groups = groupGoals(items, folders.data ?? []);
  const visible = folderId ? groups.filter((group) => group.folder?.id === folderId) : groups;

  const cardOf = (view: GoalView) => (
    <GoalCard
      key={view.goal.id}
      wsId={wsId}
      view={view}
      members={members.data ?? []}
      canWrite={canWrite(view)}
      trashed={trash}
      onValue={(target, current) => {
        void actions.setTargetValue(view.goal.id, target, current);
      }}
      onEdit={() => {
        setEditing(view);
      }}
      onComplete={() => {
        editGoal.mutate({ goalId: view.goal.id, body: { completed: !view.goal.completedAt } });
      }}
      onDelete={() => {
        setRemoving(view);
      }}
      onRestore={() => {
        restore.mutate(view.goal.id);
      }}
      onPurge={() => {
        setPurging(view);
      }}
    />
  );

  return (
    <div className="flex min-w-0 flex-col gap-4 pb-10">
      <PageHeader
        wsId={wsId}
        title="Metas"
        description="O progresso de cada meta é a média dos alvos. Alvo de tarefas anda sozinho quando a tarefa é concluída."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setFolderEditing(null);
                setFolderOpen(true);
              }}
            >
              Nova pasta
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setEditing(null);
                setGoalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nova meta
            </Button>
          </div>
        }
      />

      <div className="flex min-w-0 flex-col gap-4 px-4 md:px-6">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {trash ? (
            <p className="min-w-0 text-[13px] text-muted">
              Lixeira das metas. Uma meta excluída fica aqui por {GOAL_TRASH_DAYS} dias e depois é
              apagada sozinha.
            </p>
          ) : (
            <div role="group" aria-label="Pastas de metas" className="flex min-w-0 flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={folderId === null}
                onClick={() => {
                  setFolderId(null);
                }}
                className={cn(CHIP, folderId === null ? CHIP_ON : CHIP_OFF)}
              >
                Todas
              </button>
              {(folders.data ?? []).map((folder) => (
                <button
                  key={folder.id}
                  type="button"
                  aria-pressed={folderId === folder.id}
                  onClick={() => {
                    setFolderId(folder.id);
                  }}
                  className={cn(CHIP, folderId === folder.id ? CHIP_ON : CHIP_OFF)}
                >
                  {folder.name}
                </button>
              ))}
            </div>
          )}

          <div className="ml-auto flex items-center gap-2">
            {trash ? null : (
              <button
                type="button"
                aria-pressed={mine}
                onClick={() => {
                  setMine((current) => !current);
                }}
                className={cn(CHIP, mine ? CHIP_ON : CHIP_OFF)}
              >
                Minhas metas
              </button>
            )}
            <button
              type="button"
              aria-pressed={trash}
              onClick={() => {
                setTrash((current) => !current);
              }}
              className={cn(CHIP, 'inline-flex items-center gap-1', trash ? CHIP_ON : CHIP_OFF)}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Lixeira
            </button>
          </div>
        </div>

        {goals.isPending ? (
          <Skeleton className="h-40 w-full rounded-2xl" />
        ) : trash ? (
          items.length === 0 ? (
            <EmptyState
              title="A lixeira está vazia"
              description="Metas excluídas aparecem aqui por 30 dias, com a opção de restaurar."
              icon={<Trash2 className="h-6 w-6" aria-hidden="true" />}
            />
          ) : (
            <div className="flex min-w-0 max-w-[1040px] flex-col gap-3">{items.map(cardOf)}</div>
          )
        ) : items.length === 0 && (folders.data ?? []).length === 0 ? (
          <EmptyState
            title="Nenhuma meta por aqui"
            description="Crie a primeira meta e some alvos de número, moeda, sim/não ou tarefas."
            icon={<Target className="h-6 w-6" aria-hidden="true" />}
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setEditing(null);
                  setGoalOpen(true);
                }}
              >
                Nova meta
              </Button>
            }
          />
        ) : (
          <div className="flex min-w-0 max-w-[1040px] flex-col gap-6">
            {visible.map(({ folder, goals: inFolder }) => (
              <section
                key={folder?.id ?? 'sem-pasta'}
                className="flex min-w-0 flex-col gap-3"
                aria-label={folder?.name ?? 'Sem pasta'}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <h2 className="min-w-0 break-words text-[15px] font-semibold text-ink">
                    {folder?.name ?? 'Sem pasta'}
                  </h2>

                  {folder ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Ações da pasta ${folder.name}`}
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <DropdownMenuItem
                          onSelect={() => {
                            setFolderEditing(folder);
                            setFolderOpen(true);
                          }}
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                          Renomear pasta
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="text-danger"
                          onSelect={() => {
                            setFolderRemoving(folder);
                          }}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          Excluir pasta
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </div>

                {inFolder.length === 0 ? (
                  <p className="text-[13px] text-muted">Nenhuma meta nesta pasta.</p>
                ) : (
                  inFolder.map(cardOf)
                )}
              </section>
            ))}
          </div>
        )}
      </div>

      <GoalDialog
        wsId={wsId}
        open={goalOpen || editing !== null}
        onOpenChange={(open) => {
          setGoalOpen(open);

          if (!open) {
            setEditing(null);
          }
        }}
        folders={folders.data ?? []}
        view={editing}
        {...(folderId && !editing ? { folderId } : {})}
        onCreate={(body) => {
          newGoal.mutate(body);
        }}
        onUpdate={(goalId, body) => {
          editGoal.mutate({ goalId, body });
        }}
      />

      <FolderDialog
        open={folderOpen}
        onOpenChange={(open) => {
          setFolderOpen(open);

          if (!open) {
            setFolderEditing(null);
          }
        }}
        folder={folderEditing}
        onSave={(name) => {
          if (folderEditing) {
            renameFolder.mutate({ id: folderEditing.id, name });
          } else {
            newFolder.mutate(name);
          }
        }}
      />

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRemoving(null);
          }
        }}
        title={`Excluir ${removing?.goal.name ?? 'a meta'}?`}
        description={`A meta e os ${String(removing?.targets.length ?? 0)} alvos dela vão para a lixeira das Metas e podem ser restaurados por ${String(GOAL_TRASH_DAYS)} dias.`}
        confirmLabel="Excluir"
        danger
        pending={removeGoal.isPending}
        onConfirm={() => {
          if (removing) {
            removeGoal.mutate(removing);
          }
        }}
      />

      <ConfirmDialog
        open={purging !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPurging(null);
          }
        }}
        title={`Apagar ${purging?.goal.name ?? 'a meta'} de vez?`}
        description="A meta e os alvos dela saem do banco. Esta ação não se desfaz."
        confirmLabel="Apagar de vez"
        danger
        pending={purge.isPending}
        onConfirm={() => {
          if (purging) {
            purge.mutate(purging);
          }
        }}
      />

      <ConfirmDialog
        open={folderRemoving !== null}
        onOpenChange={(open) => {
          if (!open) {
            setFolderRemoving(null);
          }
        }}
        title={`Excluir a pasta ${folderRemoving?.name ?? ''}?`}
        description="As metas da pasta não são excluídas: elas continuam na lista, fora de pasta."
        confirmLabel="Excluir pasta"
        danger
        pending={removeFolder.isPending}
        onConfirm={() => {
          if (folderRemoving) {
            removeFolder.mutate(folderRemoving.id);
          }
        }}
      />
    </div>
  );
}
