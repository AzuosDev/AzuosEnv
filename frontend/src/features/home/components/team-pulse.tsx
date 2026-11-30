import { Link } from '@tanstack/react-router';
import { formatDistanceToNow } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Users } from 'lucide-react';
import type { Activity, WorkspaceMemberItem } from '@/api/types';
import { Avatar } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { ACTIVITY_ACTION_LABEL } from '@/features/views/team-model';
import { cn } from '@/lib/utils';
import { loadRows, type LoadTone } from '../pulse-model';
import type { WorkloadResult } from '@/api/types';
import { Panel } from './panel';

/** Cor da barra por situação: acima da capacidade, normal e ocioso. */
const BAR: Record<LoadTone, string> = {
  over: 'bg-danger',
  ok: 'bg-accent',
  low: 'bg-info',
};

export interface TeamPulseProps {
  wsId: string;
  workload: WorkloadResult | undefined;
  activity: Activity[];
  members: WorkspaceMemberItem[];
  loading: boolean;
}

function relative(iso: string): string {
  const date = new Date(iso);

  return Number.isNaN(date.getTime())
    ? ''
    : formatDistanceToNow(date, { locale: ptBR, addSuffix: true });
}

/** Nome de quem fez; o ator fora da lista de membros vira "Alguém". */
function actorName(members: WorkspaceMemberItem[], actorId: string): string {
  return members.find((member) => member.userId.id === actorId)?.userId.name ?? 'Alguém';
}

/** "Ana atualizou uma tarefa" — a frase curta da linha do feed. */
function activityText(item: Activity, members: WorkspaceMemberItem[]): string {
  const who = actorName(members, item.actorId);
  const what = item.entityType === 'comment' ? 'um comentário' : 'uma tarefa';

  return `${who} · ${ACTIVITY_ACTION_LABEL[item.action].toLowerCase()} de ${what}`;
}

/**
 * Pulso da equipe, só para quem administra o workspace: quanto cada pessoa tem
 * na semana contra a capacidade dela, e o que acabou de acontecer.
 */
export function TeamPulse({ wsId, workload, activity, members, loading }: TeamPulseProps) {
  const rows = loadRows(workload);

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:flex-row">
      <Panel
        title="Carga da equipe"
        icon={<Users className="h-4 w-4" aria-hidden="true" />}
        meta="esta semana"
        className="flex-1"
        bodyClassName="flex flex-col gap-2.5 p-3"
      >
        {loading ? (
          <>
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
          </>
        ) : rows.length === 0 ? (
          <p className="text-[12.5px] text-muted">Ninguém com horas lançadas nesta semana.</p>
        ) : (
          rows.map((row) => (
            <div
              key={row.userId}
              className="grid grid-cols-[28px_minmax(0,1fr)_auto] gap-x-3 gap-y-1.5"
            >
              <Avatar name={row.name} className="h-7 w-7 text-[11px]" />
              <span className="min-w-0 self-center truncate text-[12.5px] text-ink">
                {row.name}
              </span>
              <span
                className={cn(
                  'self-center text-[12px] tabular-nums',
                  row.tone === 'over' ? 'font-semibold text-danger' : 'text-muted',
                )}
              >
                {Math.round(row.total)} h / {Math.round(row.capacity)} h
              </span>
              <span className="col-span-2 col-start-2 h-[7px] overflow-hidden rounded-full bg-surface-2">
                <span
                  className={cn('block h-full rounded-full', BAR[row.tone])}
                  style={{ width: `${String(Math.min(Math.round(row.ratio * 100), 100))}%` }}
                />
              </span>
            </div>
          ))
        )}
      </Panel>

      <Panel
        title="Ao vivo"
        icon={
          <span
            className="block h-1.5 w-1.5 rounded-full bg-success ring-4 ring-success/20"
            aria-hidden="true"
          />
        }
        className="flex-1"
        action={
          <Link
            to="/w/$wsId/tudo"
            params={{ wsId }}
            className="text-[12px] text-muted hover:text-ink"
          >
            Tudo
          </Link>
        }
      >
        {loading ? (
          <div className="flex flex-col gap-2 p-4">
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
          </div>
        ) : activity.length === 0 ? (
          <p className="px-4 py-6 text-[12.5px] text-muted">Nada mexeu por aqui ainda hoje.</p>
        ) : (
          <ul className="flex flex-col py-1">
            {activity.map((item) => (
              <li key={item.id} className="flex items-center gap-3 px-4 py-1.5">
                <Avatar name={actorName(members, item.actorId)} className="h-6 w-6 text-[10px]" />
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-body">
                  {activityText(item, members)}
                </span>
                <time className="shrink-0 text-[11.5px] tabular-nums text-muted">
                  {relative(item.createdAt)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
