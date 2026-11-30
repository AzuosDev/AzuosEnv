import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { taskQuery } from '@/features/tasks/api';
import { useTick, useTimer } from '@/features/tasks/hooks/use-timer';
import { elapsedSeconds, formatStopwatch } from '@/features/tasks/time-fields';
import { greeting, todayLabel, type HomeCounts } from '../home-model';

export interface HomeHeaderProps {
  wsId: string;
  name: string;
  counts: HomeCounts;
  now: Date;
}

const CHIP =
  'inline-flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-[12.5px] text-body transition-colors hover:border-scene-line hover:bg-surface-2 hover:text-ink md:h-8 md:px-3';

/** Conteúdo do atalho: bolinha da cor do assunto, número e palavra. */
function chip(value: number, label: string, dot: string) {
  return (
    <>
      <span className={`h-[7px] w-[7px] shrink-0 rounded-full ${dot}`} aria-hidden="true" />
      <span className="whitespace-nowrap">
        <b className="font-bold tabular-nums text-ink">{value}</b> {label}
      </span>
    </>
  );
}

/** Cronômetro em andamento; sem nada rodando o espaço não é desenhado. */
function RunningCard({ wsId }: { wsId: string }) {
  const { running, stop, pending } = useTimer(wsId);
  const now = useTick(Boolean(running));
  const task = useQuery({
    ...taskQuery(wsId, running?.taskId ?? ''),
    enabled: Boolean(running?.taskId),
  });

  if (!running) {
    return null;
  }

  const seconds = elapsedSeconds(running.start, now);

  return (
    <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-scene-line bg-scene px-4 py-3 md:ml-auto">
      <span className="flex h-6 shrink-0 items-end gap-[3px]" aria-hidden="true">
        <span className="h-2 w-[3px] rounded-sm bg-accent" />
        <span className="h-5 w-[3px] rounded-sm bg-accent" />
        <span className="h-3.5 w-[3px] rounded-sm bg-accent" />
        <span className="h-6 w-[3px] rounded-sm bg-accent" />
      </span>

      <span className="min-w-0">
        <span
          role="timer"
          aria-label={`Cronômetro em andamento: ${formatStopwatch(seconds)}`}
          className="block text-[20px] font-bold leading-none tabular-nums text-ink"
        >
          {formatStopwatch(seconds)}
        </span>
        {task.data ? (
          <Link
            to="/w/$wsId/t/$customId"
            params={{ wsId, customId: task.data.customId }}
            className="mt-1 block max-w-[220px] truncate text-[12px] text-muted hover:text-ink"
          >
            em <b className="font-semibold text-signal">{task.data.customId}</b> · {task.data.name}
          </Link>
        ) : null}
      </span>

      <Button
        variant="outline"
        size="icon"
        aria-label="Parar o cronômetro"
        disabled={pending}
        className="shrink-0"
        onClick={stop}
      >
        <Square className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

/**
 * Abertura da Home: quem está entrando, que dia é, os quatro números do dia
 * (cada um é um atalho) e o cronômetro em andamento.
 */
export function HomeHeader({ wsId, name, counts, now }: HomeHeaderProps) {
  const first = name.trim().split(/\s+/)[0] ?? name;

  return (
    <header className="flex flex-col gap-4 md:flex-row md:items-end">
      <div className="min-w-0">
        <h1 className="heading text-2xl md:text-[30px]">
          {greeting(now)}, {first}
        </h1>
        <p className="mt-1.5 text-[13px] text-muted">{todayLabel(now)}</p>

        <div className="mt-3.5 flex flex-wrap gap-2">
          <Link to="/w/$wsId/minhas-tarefas" params={{ wsId }} className={CHIP}>
            {chip(counts.overdue, 'atrasadas', 'bg-danger')}
          </Link>
          <Link to="/w/$wsId/minhas-tarefas" params={{ wsId }} className={CHIP}>
            {chip(counts.today, 'para hoje', 'bg-warning')}
          </Link>
          <Link to="/w/$wsId/inbox" params={{ wsId }} className={CHIP}>
            {chip(counts.inbox, 'no inbox', 'bg-accent')}
          </Link>
          <Link to="/w/$wsId/timesheets" params={{ wsId }} className={CHIP}>
            {chip(counts.running, 'em andamento', 'bg-success')}
          </Link>
        </div>
      </div>

      <RunningCard wsId={wsId} />
    </header>
  );
}
