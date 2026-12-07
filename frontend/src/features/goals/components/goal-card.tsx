import { Link } from '@tanstack/react-router';
import {
  ChevronDown,
  ChevronUp,
  CircleCheck,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import type { GoalTarget, GoalView, WorkspaceMemberItem } from '@/api/types';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { deletedLabel, goalDueLabel, percentLabel, progressTone } from '../goal-model';
import { TargetRow } from './target-row';

export interface GoalCardProps {
  wsId: string;
  view: GoalView;
  members: WorkspaceMemberItem[];
  canWrite: boolean;
  onValue: (target: GoalTarget, current: number) => void;
  /** Cartão da lixeira: no lugar de editar, restaura ou apaga de vez. */
  trashed?: boolean;
  onEdit?: () => void;
  onComplete?: () => void;
  onDelete?: () => void;
  onRestore?: () => void;
  onPurge?: () => void;
}

const TONE_TEXT: Record<string, string> = {
  success: 'text-success',
  accent: 'text-accent',
  warning: 'text-warning',
  danger: 'text-danger',
  /* Meta sem alvo nenhum: 0% em vermelho parecia fracasso, e é só meta nova. */
  empty: 'text-muted',
};

const TONE_BAR: Record<string, string> = {
  success: 'bg-success',
  accent: 'bg-accent',
  warning: 'bg-warning',
  danger: 'bg-danger',
  empty: 'bg-line',
};

/** Nomes dos donos, ou "Sem dono" quando a meta não tem ninguém. */
export function ownersLabel(view: GoalView, members: WorkspaceMemberItem[]): string {
  const names = view.goal.ownerIds
    .map((id) => members.find((member) => member.userId.id === id)?.userId.name)
    .filter((name): name is string => Boolean(name));

  return names.length === 0 ? 'Sem dono' : names.join(', ');
}

/** Cartão da meta: progresso, donos, prazo e os alvos que abrem no próprio cartão. */
export function GoalCard({
  wsId,
  view,
  members,
  canWrite,
  onValue,
  trashed = false,
  onEdit,
  onComplete,
  onDelete,
  onRestore,
  onPurge,
}: GoalCardProps) {
  const [open, setOpen] = useState(false);
  const noTargets = view.targets.length === 0;
  const tone = noTargets ? 'empty' : progressTone(view.progress);
  const due = goalDueLabel(view.goal);
  const gone = deletedLabel(view.goal);

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="min-w-0 break-words text-[17px] font-semibold text-ink">
            {trashed ? (
              <span className="text-muted">{view.goal.name}</span>
            ) : (
              /* No toque o nome é o caminho para a meta: alvo de 44 px. */
              <Link
                to="/w/$wsId/metas/$goalId"
                params={{ wsId, goalId: view.goal.id }}
                className="inline-flex min-h-11 items-center text-ink no-underline hover:text-accent md:min-h-0"
              >
                {view.goal.name}
              </Link>
            )}
          </h3>
          <span className="text-[12.5px] text-muted">
            {ownersLabel(view, members)}
            {due ? ` · prazo ${due}` : ''}
            {view.goal.completedAt ? ' · concluída' : ''}
            {gone ? ` · ${gone}` : ''}
          </span>
        </div>

        <span className={cn('text-2xl font-semibold', TONE_TEXT[tone])}>
          {noTargets ? (
            <span className="text-[13px] font-normal">Sem alvos</span>
          ) : (
            percentLabel(view.progress)
          )}
        </span>

        {trashed ? null : (
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={open}
            onClick={() => {
              setOpen((current) => !current);
            }}
          >
            {open ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
            {open ? 'Recolher alvos' : `Alvos (${String(view.targets.length)})`}
          </Button>
        )}

        {canWrite ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" aria-label={`Ações da meta ${view.goal.name}`}>
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {trashed ? (
                <>
                  <DropdownMenuItem onSelect={onRestore}>
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    Restaurar meta
                  </DropdownMenuItem>
                  <DropdownMenuItem className="text-danger" onSelect={onPurge}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Excluir de vez
                  </DropdownMenuItem>
                </>
              ) : (
                <>
                  <DropdownMenuItem onSelect={onEdit}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    Editar meta
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={onComplete}>
                    <CircleCheck className="h-4 w-4" aria-hidden="true" />
                    {view.goal.completedAt ? 'Reabrir meta' : 'Concluir meta'}
                  </DropdownMenuItem>
                  <DropdownMenuItem className="text-danger" onSelect={onDelete}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Excluir meta
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>

      <div
        className="h-2 overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-valuenow={Math.round(view.progress)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Progresso de ${view.goal.name}`}
      >
        <div
          className={cn('h-2 rounded-full', TONE_BAR[tone])}
          style={{ width: `${String(Math.min(100, view.progress))}%` }}
        />
      </div>

      {open && !trashed ? (
        view.targets.length === 0 ? (
          <p className="border-t border-line pt-3 text-[13px] text-muted">
            Esta meta ainda não tem alvos.{' '}
            <Link
              to="/w/$wsId/metas/$goalId"
              params={{ wsId, goalId: view.goal.id }}
              className="text-accent"
            >
              Abrir a meta para criar o primeiro
            </Link>
            .
          </p>
        ) : (
          <div className="flex flex-col">
            {view.targets.map((target) => (
              <TargetRow
                key={target.id}
                target={target}
                wsId={wsId}
                canWrite={canWrite}
                onValue={onValue}
              />
            ))}
          </div>
        )
      ) : null}
    </section>
  );
}
