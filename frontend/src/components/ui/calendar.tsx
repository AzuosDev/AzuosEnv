import {
  addDays,
  addMonths,
  format,
  isSameDay,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfToday,
  startOfWeek,
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function parseDay(day: string): Date | null {
  if (day === '') {
    return null;
  }

  const parsed = parseISO(day);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export interface CalendarProps {
  /** Dia selecionado em yyyy-MM-dd; vazio quando não há data. */
  value: string;
  onSelect: (day: string) => void;
  className?: string;
}

/** Calendário próprio (sem o picker do navegador), só com os tokens do tema. */
export function Calendar({ value, onSelect, className }: CalendarProps) {
  const selected = parseDay(value);
  const today = startOfToday();
  const [month, setMonth] = useState(() => startOfMonth(selected ?? today));

  const days = useMemo(() => {
    const first = startOfWeek(startOfMonth(month), { locale: ptBR });

    return Array.from({ length: 42 }, (_, index) => addDays(first, index));
  }, [month]);

  const cellClass =
    'flex h-9 w-9 items-center justify-center rounded-lg text-[13px] tabular-nums outline-none transition-colors hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent/40';

  return (
    <div className={cn('w-full select-none', className)}>
      <div className="mb-2 flex items-center justify-between gap-1">
        <button
          type="button"
          aria-label="Mês anterior"
          onClick={() => {
            setMonth(addMonths(month, -1));
          }}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted outline-none transition-colors hover:bg-surface-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </button>

        <span aria-live="polite" className="text-[13px] font-medium capitalize text-ink">
          {format(month, 'MMMM yyyy', { locale: ptBR })}
        </span>

        <button
          type="button"
          aria-label="Próximo mês"
          onClick={() => {
            setMonth(addMonths(month, 1));
          }}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted outline-none transition-colors hover:bg-surface-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
      </div>

      <div className="grid grid-cols-7 justify-items-center gap-y-0.5">
        {WEEKDAYS.map((weekday, index) => (
          <span
            key={`${weekday}-${String(index)}`}
            aria-hidden
            className="flex h-7 w-9 items-center justify-center text-[11px] font-medium uppercase text-muted"
          >
            {weekday.slice(0, 1)}
          </span>
        ))}

        {days.map((day) => {
          const iso = format(day, 'yyyy-MM-dd');
          const isSelected = selected !== null && isSameDay(day, selected);
          const isToday = isSameDay(day, today);
          const outside = !isSameMonth(day, month);

          return (
            <button
              key={iso}
              type="button"
              aria-pressed={isSelected}
              aria-label={format(day, "d 'de' MMMM 'de' yyyy", { locale: ptBR })}
              onClick={() => {
                setMonth(startOfMonth(day));
                onSelect(iso);
              }}
              className={cn(
                cellClass,
                outside ? 'text-muted/55' : 'text-body',
                isToday &&
                  !isSelected &&
                  'font-semibold text-accent ring-1 ring-inset ring-accent/45',
                isSelected && 'bg-accent font-semibold text-on-signal hover:bg-accent',
              )}
            >
              {format(day, 'd')}
            </button>
          );
        })}
      </div>
    </div>
  );
}
