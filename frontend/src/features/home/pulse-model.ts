import type { WaConversationItem, WorkloadResult } from '@/api/types';
import { formatMinutes } from '@/features/tasks/time-fields';

/** Acima disso a pessoa está com mais horas do que a capacidade da semana. */
const OVER = 1;

/** Abaixo disso sobra agenda; é o lado ocioso, não o sobrecarregado. */
const LOW = 0.45;

export type LoadTone = 'over' | 'ok' | 'low';

export interface LoadRow {
  userId: string;
  name: string;
  total: number;
  capacity: number;
  /** 0 a 1; acima de 1 a barra enche e troca de cor. */
  ratio: number;
  tone: LoadTone;
}

/** Carga por pessoa na semana, da mais apertada para a mais folgada. */
export function loadRows(workload: WorkloadResult | undefined): LoadRow[] {
  if (!workload) {
    return [];
  }

  return workload.members
    .map((member) => {
      const ratio = member.capacity > 0 ? member.total / member.capacity : 0;
      const tone: LoadTone = ratio > OVER ? 'over' : ratio < LOW ? 'low' : 'ok';

      return {
        userId: member.userId,
        name: member.name,
        total: member.total,
        capacity: member.capacity,
        ratio,
        tone,
      };
    })
    .sort((a, b) => b.ratio - a.ratio);
}

export interface QueueSummary {
  waiting: number;
  urgent: number;
  /** Minutos que a conversa mais antiga da fila está esperando. */
  oldestMinutes: number | null;
}

/** Resumo da fila do WhatsApp: quantas esperam e há quanto tempo. */
export function queueSummary(items: WaConversationItem[], now = new Date()): QueueSummary {
  let oldest: number | null = null;

  for (const item of items) {
    const at = item.lastInboundAt ?? item.lastMessageAt;
    const date = at ? new Date(at) : null;

    if (!date || Number.isNaN(date.getTime())) {
      continue;
    }

    const minutes = Math.max(Math.round((now.getTime() - date.getTime()) / 60_000), 0);

    oldest = oldest === null ? minutes : Math.max(oldest, minutes);
  }

  return {
    waiting: items.length,
    urgent: items.filter((item) => item.priority === 'urgent' || item.priority === 'high').length,
    oldestMinutes: oldest,
  };
}

/** A espera da fila; sem ninguém esperando o lugar fica com o travessão. */
export function formatWait(minutes: number | null): string {
  return minutes === null ? '—' : formatMinutes(minutes);
}
