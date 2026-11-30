import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface PanelProps {
  title: string;
  /** Ícone do título, sempre do lucide e sempre em accent. */
  icon?: ReactNode;
  /** Texto curto à direita do título (contagem, período). */
  meta?: ReactNode;
  /** Link ou botão que leva à tela cheia do assunto. */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}

/**
 * Casca dos blocos da Home. Um painel só: mesma borda, mesmo cabeçalho e mesmo
 * fundo em toda a tela, para a leitura não trocar de vocabulário a cada bloco.
 */
export function Panel({
  title,
  icon,
  meta,
  action,
  children,
  className,
  bodyClassName,
}: PanelProps) {
  return (
    <section
      className={cn(
        'flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface',
        className,
      )}
    >
      <div className="flex min-h-[46px] items-center gap-2 border-b border-line px-4 py-2">
        {icon ? (
          <span className="flex shrink-0 text-accent" aria-hidden="true">
            {icon}
          </span>
        ) : null}
        <h2 className="min-w-0 truncate text-[13.5px] font-semibold text-ink">{title}</h2>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {meta ? <span className="text-[12px] text-muted">{meta}</span> : null}
          {action}
        </div>
      </div>
      <div className={cn('min-w-0', bodyClassName)}>{children}</div>
    </section>
  );
}
