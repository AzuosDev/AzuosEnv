import { format, parseISO, startOfToday } from 'date-fns';
import { CalendarDays } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/** Dia yyyy-MM-dd em dd/MM/yyyy; vazio quando não há data válida. */
function dayLabel(day: string): string {
  if (day === '') {
    return '';
  }

  const parsed = parseISO(day);

  return Number.isNaN(parsed.getTime()) ? '' : format(parsed, 'dd/MM/yyyy');
}

export interface DateInputProps {
  /** Dia em yyyy-MM-dd; vazio quando não há data. */
  value: string;
  onChange: (day: string) => void;
  id?: string;
  /** Nome acessível quando não existe label visível ligado pelo id. */
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  /** Mostra o botão Limpar; desligue quando a data é obrigatória. */
  clearable?: boolean;
  title?: string;
  /** Classe do botão que abre o calendário (para peles diferentes do padrão). */
  className?: string;
  align?: 'start' | 'center' | 'end';
}

/** Campo de data com o calendário do sistema, sem o picker do navegador. */
export function DateInput({
  value,
  onChange,
  id,
  label,
  placeholder = 'dd/mm/aaaa',
  disabled = false,
  clearable = true,
  title,
  className,
  align = 'start',
}: DateInputProps) {
  const [open, setOpen] = useState(false);
  const text = dayLabel(value);

  const pick = (day: string) => {
    onChange(day);
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          disabled={disabled}
          aria-label={label}
          title={title}
          className={cn(
            'flex h-11 w-full items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 text-left text-ink outline-none transition-colors focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/25 disabled:opacity-45 md:h-10',
            className,
          )}
        >
          <span className={cn('truncate tabular-nums', text === '' && 'text-muted')}>
            {text === '' ? placeholder : text}
          </span>
          <CalendarDays className="h-4 w-4 shrink-0 text-muted" aria-hidden />
        </button>
      </PopoverTrigger>

      <PopoverContent align={align} className="w-[292px]">
        <Calendar value={value} onSelect={pick} />

        <div
          className={cn(
            'mt-2 flex items-center gap-2 border-t border-line pt-2',
            clearable ? 'justify-between' : 'justify-end',
          )}
        >
          {clearable ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                pick('');
              }}
            >
              Limpar
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              pick(format(startOfToday(), 'yyyy-MM-dd'));
            }}
          >
            Hoje
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
