import { Link } from '@tanstack/react-router';
import { Clock } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { formatMinutes } from '@/features/tasks/time-fields';
import type { DayLine as DayLineData } from '../day-line-model';
import { Panel } from './panel';

export interface DayLineProps {
  wsId: string;
  data: DayLineData;
  loading: boolean;
  nowLabel: string;
}

function hourLabel(hour: number): string {
  return String(hour).padStart(2, '0');
}

/** Legenda do cabeçalho: diz o que cada forma da régua significa. */
function Legend() {
  return (
    <span className="hidden items-center gap-3 text-[11.5px] text-muted lg:flex">
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-sm bg-scene-line" aria-hidden="true" />
        compromisso
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-sm bg-accent" aria-hidden="true" />
        tempo
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-2 w-2 rotate-45 rounded-[2px] bg-warning" aria-hidden="true" />
        prazo
      </span>
    </span>
  );
}

/**
 * A régua do dia: das primeiras às últimas horas em uma linha só, com os
 * compromissos da agenda em cima, o tempo já registrado embaixo, os prazos como
 * losangos e o marcador do agora. É o único elemento da Home que anima na
 * carga, e só uma vez.
 */
export function DayLine({ wsId, data, loading, nowLabel }: DayLineProps) {
  const span = data.window.endHour - data.window.startHour;

  return (
    <Panel
      title="Linha do dia"
      icon={<Clock className="h-4 w-4" aria-hidden="true" />}
      meta={<Legend />}
      action={
        <span className="text-[12px] font-semibold tabular-nums text-ink">
          {formatMinutes(data.trackedMinutes)} hoje
        </span>
      }
    >
      {loading ? (
        <div className="p-4">
          <Skeleton className="h-[116px]" />
        </div>
      ) : (
        <div className="px-4 pb-3 pt-4">
          {data.allDay.length > 0 ? (
            <ul className="mb-3 flex flex-wrap gap-2">
              {data.allDay.map((event) => (
                <li
                  key={event.id}
                  className="rounded-lg border border-scene-line bg-scene px-2.5 py-1 text-[12px] text-ink"
                >
                  {event.title} <span className="text-muted">· dia inteiro</span>
                </li>
              ))}
            </ul>
          ) : null}

          <div className="relative h-[116px]">
            {/* Grade das horas, atrás de tudo. */}
            <div className="absolute inset-x-0 bottom-[26px] top-0" aria-hidden="true">
              {data.hours.map((hour) => {
                const left = ((hour - data.window.startHour) / span) * 100;

                return (
                  <span
                    key={hour}
                    className="absolute bottom-0 top-0 w-px bg-line"
                    style={{ left: `${String(left)}%` }}
                  />
                );
              })}
            </div>

            {data.events.map((event) => (
              <Link
                key={event.id}
                to="/w/$wsId/planner"
                params={{ wsId }}
                aria-label={`${event.timeLabel} — ${event.title}`}
                className="absolute top-2 flex h-12 flex-col overflow-hidden rounded-lg border border-scene-line bg-scene px-2 py-1.5 transition-colors hover:border-accent"
                style={{ left: `${String(event.leftPct)}%`, width: `${String(event.widthPct)}%` }}
              >
                <span className="text-[11px] font-bold leading-none tabular-nums text-accent">
                  {event.timeLabel}
                </span>
                <span className="mt-1 truncate text-[11.5px] font-medium text-ink">
                  {event.title}
                </span>
              </Link>
            ))}

            {/* Trilho do tempo registrado e os pedaços já lançados. */}
            <div
              className="absolute inset-x-0 top-[66px] h-[9px] rounded-full bg-surface-2"
              aria-hidden="true"
            />
            {data.tracked.map((item, index) => (
              <span
                key={item.id}
                className={`day-grow absolute top-[66px] h-[9px] rounded-full ${
                  item.live ? 'bg-signal' : 'bg-accent/60'
                }`}
                style={{
                  left: `${String(item.leftPct)}%`,
                  width: `${String(item.widthPct)}%`,
                  animationDelay: `${String(index * 0.06)}s`,
                }}
                aria-hidden="true"
              />
            ))}

            {data.due.map((item) => (
              <Link
                key={item.id}
                to="/w/$wsId/t/$customId"
                params={{ wsId, customId: item.customId }}
                aria-label={`${item.customId} ${item.name} vence às ${item.timeLabel}`}
                className="absolute top-[58px] flex -translate-x-1/2 flex-col items-center gap-1"
                style={{ left: `${String(item.leftPct)}%` }}
              >
                <span
                  className={`h-[9px] w-[9px] rotate-45 rounded-[2px] ${
                    item.overdue ? 'bg-danger' : 'bg-warning'
                  }`}
                  aria-hidden="true"
                />
                <span
                  className={`whitespace-nowrap text-[11px] font-bold tabular-nums ${
                    item.overdue ? 'text-danger' : 'text-body'
                  }`}
                >
                  {item.customId} · {item.timeLabel}
                </span>
              </Link>
            ))}

            {data.nowPct === null ? null : (
              <div
                className="day-now absolute bottom-[26px] top-0 w-0.5 rounded-sm bg-danger"
                style={{ left: `${String(data.nowPct)}%` }}
              >
                <span
                  className="absolute -left-[3px] -top-1 h-2 w-2 rounded-full bg-danger ring-4 ring-danger/20"
                  aria-hidden="true"
                />
                <span className="absolute -top-2 left-2.5 rounded-md border border-line bg-surface px-1.5 text-[11px] font-bold tabular-nums text-danger">
                  {nowLabel}
                </span>
              </div>
            )}

            <div className="absolute inset-x-0 bottom-0 h-[22px]" aria-hidden="true">
              {data.hours.map((hour, index) => {
                const left = ((hour - data.window.startHour) / span) * 100;
                const shift =
                  index === 0
                    ? 'translate-x-0'
                    : index === data.hours.length - 1
                      ? '-translate-x-full'
                      : '-translate-x-1/2';

                return (
                  <span
                    key={hour}
                    className={`absolute top-1 text-[11px] tabular-nums text-muted ${shift}`}
                    style={{ left: `${String(left)}%` }}
                  >
                    {hourLabel(hour)}
                  </span>
                );
              })}
            </div>
          </div>

          <p className="sr-only">
            {data.empty
              ? 'Nenhum compromisso, prazo ou tempo registrado hoje.'
              : `${String(data.events.length)} compromissos, ${String(data.due.length)} prazos e ${formatMinutes(data.trackedMinutes)} registradas hoje.`}
          </p>

          {data.empty ? (
            <p className="pt-1 text-[12.5px] text-muted">
              Dia aberto: nenhum compromisso, prazo ou tempo registrado até agora.
            </p>
          ) : null}
        </div>
      )}
    </Panel>
  );
}
