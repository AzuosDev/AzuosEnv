import { Link } from '@tanstack/react-router';
import { ChevronRight, Clock, MessageCircle } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import type { WaConversationItem } from '@/api/types';
import { formatWait, queueSummary } from '../pulse-model';

export interface WhatsappStripProps {
  wsId: string;
  conversations: WaConversationItem[];
  now: Date;
}

/** Quantos rostos da fila cabem na faixa antes do "+n". */
const FACES = 4;

/**
 * Fila do WhatsApp na Home. Só aparece para quem tem nível no módulo, e só
 * quando há alguém esperando: a faixa é um alarme, não um enfeite fixo.
 */
export function WhatsappStrip({ wsId, conversations, now }: WhatsappStripProps) {
  const summary = queueSummary(conversations, now);

  if (summary.waiting === 0) {
    return null;
  }

  const faces = conversations.slice(0, FACES);
  const rest = summary.waiting - faces.length;

  return (
    <Link
      to="/w/$wsId/whatsapp"
      params={{ wsId }}
      search={{ aba: 'conversas', filtro: 'waiting' }}
      className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-line bg-surface px-4 py-2.5 transition-colors hover:border-scene-line"
    >
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success/15 text-success"
        aria-hidden="true"
      >
        <MessageCircle className="h-5 w-5" />
      </span>

      <span className="min-w-0">
        <span className="block text-[13.5px] font-semibold text-ink">Central do WhatsApp</span>
        <span className="mt-0.5 block text-[12px] text-muted">
          <b className="font-semibold text-ink">
            {summary.waiting} {summary.waiting === 1 ? 'conversa' : 'conversas'}
          </b>{' '}
          aguardando atendimento
          {summary.urgent > 0 ? ` · ${String(summary.urgent)} com prioridade` : ''}
        </span>
      </span>

      <span className="ml-auto flex shrink-0 items-center" aria-hidden="true">
        {faces.map((item, index) => (
          <Avatar
            key={item.id}
            name={item.contact?.name ?? item.contact?.profileName ?? 'Contato'}
            className={`h-8 w-8 border-2 border-surface text-[11px] ${index === 0 ? '' : '-ml-2'}`}
          />
        ))}
        {rest > 0 ? (
          <span className="-ml-2 flex h-8 w-8 items-center justify-center rounded-full border-2 border-surface bg-surface-2 text-[11px] font-bold text-muted">
            +{rest}
          </span>
        ) : null}
      </span>

      <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-warning/15 px-2.5 text-[12px] font-semibold tabular-nums text-ink">
        <Clock className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
        mais antiga: {formatWait(summary.oldestMinutes)}
      </span>

      <span className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-semibold text-accent">
        Abrir a Central
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
    </Link>
  );
}
