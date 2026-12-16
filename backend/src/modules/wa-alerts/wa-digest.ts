import { safeTimeZone } from '../../common/utils/timezone';
import { DueFields, dueDeadline } from '../tasks/task-grouping';

/**
 * Prazo como o aviso o escreve, no fuso de quem vai ler. Sem data, o aviso diz
 * "sem prazo": é informação, não ausência de informação.
 */
export function dueLabelOf(task: DueFields, timeZone: string): string {
  if (!task.dueAt) {
    return 'sem prazo';
  }

  const zone = safeTimeZone(timeZone);
  const date = new Intl.DateTimeFormat('pt-BR', {
    timeZone: zone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(task.dueAt);

  if (!task.dueHasTime) {
    return date;
  }

  const time = new Intl.DateTimeFormat('pt-BR', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(task.dueAt);

  return `${date} ${time}`;
}

/** True quando o prazo já passou no fuso de quem lê. */
export function isTaskOverdue(task: DueFields, now: Date, timeZone: string): boolean {
  const deadline = dueDeadline(task, safeTimeZone(timeZone));

  return deadline !== null && deadline.getTime() <= now.getTime();
}
