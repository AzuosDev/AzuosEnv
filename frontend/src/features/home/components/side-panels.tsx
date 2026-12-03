import { Link } from '@tanstack/react-router';
import { formatDistanceToNow } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { CalendarDays, CornerUpRight, FileText, Inbox, List, SquareCheck } from 'lucide-react';
import type { Notification, RecentItem } from '@/api/types';
import { Skeleton } from '@/components/ui/skeleton';
import { describeNotification, isUnread } from '@/features/inbox/notification-model';
import { cn } from '@/lib/utils';
import type { DayEvent } from '../day-line-model';
import { Panel } from './panel';

/** "há 4 minutos" no fuso do navegador; vazio quando a data não presta. */
function relative(iso: string | null | undefined): string {
  if (!iso) {
    return '';
  }

  const date = new Date(iso);

  return Number.isNaN(date.getTime())
    ? ''
    : formatDistanceToNow(date, { locale: ptBR, addSuffix: true });
}

const ROW =
  'flex min-h-[44px] w-full items-center gap-3 rounded-xl border border-line bg-surface-2 px-2.5 py-1.5 text-left transition-colors hover:border-scene-line md:min-h-9';

const ICON = 'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-scene text-accent';

/** Onde cada item recente abre e com que ícone ele aparece. */
function RecentRow({ wsId, item }: { wsId: string; item: RecentItem }) {
  const label = item.entity.customId
    ? `${item.entity.customId} · ${item.entity.name}`
    : item.entity.name;
  const when = relative(item.openedAt);

  const body = (
    <>
      <span className={ICON} aria-hidden="true">
        {item.entityType === 'task' ? (
          <SquareCheck className="h-4 w-4" />
        ) : item.entityType === 'list' ? (
          <List className="h-4 w-4" />
        ) : (
          <FileText className="h-4 w-4" />
        )}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[12.5px] text-ink">{label}</span>
        <span className="block text-[11.5px] text-muted">
          {item.entityType === 'task' ? 'Tarefa' : item.entityType === 'list' ? 'List' : 'Doc'}
          {when ? ` · ${when}` : ''}
        </span>
      </span>
    </>
  );

  if (item.entityType === 'task') {
    return (
      <Link
        to="/w/$wsId/t/$customId"
        params={{ wsId, customId: item.entity.customId ?? item.entityId }}
        className={ROW}
      >
        {body}
      </Link>
    );
  }

  if (item.entityType === 'list') {
    return (
      <Link to="/w/$wsId/l/$listId" params={{ wsId, listId: item.entityId }} className={ROW}>
        {body}
      </Link>
    );
  }

  return (
    <Link to="/w/$wsId/docs/$docId" params={{ wsId, docId: item.entityId }} className={ROW}>
      {body}
    </Link>
  );
}

export interface ResumePanelProps {
  wsId: string;
  items: RecentItem[];
  loading: boolean;
}

/** "Continuar": as últimas coisas abertas, para retomar sem procurar. */
export function ResumePanel({ wsId, items, loading }: ResumePanelProps) {
  return (
    <Panel
      title="Continuar"
      icon={<CornerUpRight className="h-4 w-4" aria-hidden="true" />}
      bodyClassName="flex flex-col gap-1.5 p-2.5"
    >
      {loading ? (
        <>
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
        </>
      ) : items.length === 0 ? (
        <p className="px-1 py-4 text-[12.5px] text-muted">
          Nada aberto ainda. O que você visitar aparece aqui para voltar em um clique.
        </p>
      ) : (
        items.map((item) => (
          <RecentRow key={`${item.entityType}-${item.entityId}`} wsId={wsId} item={item} />
        ))
      )}
    </Panel>
  );
}

export interface AgendaPanelProps {
  wsId: string;
  events: DayEvent[];
  /** Posição do agora na régua; separa o que já passou do que vem. */
  nowPct: number | null;
  loading: boolean;
}

/** Agenda do dia em lista, que é onde o título completo do compromisso cabe. */
export function AgendaPanel({ wsId, events, nowPct, loading }: AgendaPanelProps) {
  return (
    <Panel
      title="Agenda"
      icon={<CalendarDays className="h-4 w-4" aria-hidden="true" />}
      action={
        <Link
          to="/w/$wsId/planner"
          params={{ wsId }}
          className="text-[12px] text-muted hover:text-ink"
        >
          Planner
        </Link>
      }
    >
      {loading ? (
        <div className="flex flex-col gap-2 p-3">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : events.length === 0 ? (
        <p className="px-4 py-6 text-[12.5px] text-muted">Nenhum compromisso hoje.</p>
      ) : (
        <ul className="flex flex-col">
          {events.map((event) => {
            const past = nowPct !== null && event.leftPct + event.widthPct < nowPct;

            return (
              <li
                key={event.id}
                className="flex items-start gap-3 border-t border-line px-4 py-2 first:border-t-0"
              >
                <time
                  className={cn(
                    'w-11 shrink-0 pt-px text-[12px] font-bold tabular-nums',
                    past ? 'text-muted' : 'text-accent',
                  )}
                >
                  {event.timeLabel}
                </time>
                <span
                  className={cn(
                    'w-0.5 shrink-0 self-stretch rounded-sm',
                    past ? 'bg-line' : 'bg-scene-line',
                  )}
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span
                    className={cn(
                      'block truncate text-[12.5px]',
                      past ? 'text-muted line-through' : 'text-ink',
                    )}
                  >
                    {event.title}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export interface InboxPanelProps {
  wsId: string;
  items: Notification[];
  unread: number;
  loading: boolean;
}

/** As últimas entradas do Inbox; o resto abre na tela cheia. */
export function InboxPanel({ wsId, items, unread, loading }: InboxPanelProps) {
  return (
    <Panel
      title="Inbox"
      icon={<Inbox className="h-4 w-4" aria-hidden="true" />}
      meta={unread > 0 ? `${String(unread)} não lidas` : undefined}
      action={
        <Link
          to="/w/$wsId/inbox"
          params={{ wsId }}
          className="text-[12px] text-muted hover:text-ink"
        >
          Ver tudo
        </Link>
      }
    >
      {loading ? (
        <div className="flex flex-col gap-2 p-3">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : items.length === 0 ? (
        <p className="px-4 py-6 text-[12.5px] text-muted">Inbox limpo.</p>
      ) : (
        <ul className="flex flex-col">
          {items.map((notification) => {
            const card = describeNotification(notification);

            return (
              <li key={notification.id} className="border-t border-line first:border-t-0">
                <Link
                  to="/w/$wsId/inbox"
                  params={{ wsId }}
                  className="flex min-h-11 items-start gap-3 px-4 py-2 transition-colors hover:bg-surface-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] leading-snug text-ink">
                      {card.task ? (
                        <>
                          <b className="font-semibold">{card.task.customId}</b> {card.verb}
                        </>
                      ) : card.sender ? (
                        <>
                          <b className="font-semibold">{card.sender}</b> {card.verb}
                        </>
                      ) : (
                        card.verb
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-[11.5px] text-muted">
                      {card.task?.name ?? card.detail ?? ''}
                      {card.task?.name || card.detail ? ' · ' : ''}
                      {relative(notification.createdAt)}
                    </span>
                  </span>
                  {isUnread(notification) ? (
                    <span
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                      aria-label="não lida"
                    />
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
