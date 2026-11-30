import { queryOptions } from '@tanstack/react-query';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { queryKeys } from '@/api/keys';
import type { TimeEntry } from '@/api/types';
import { dayRange } from './day-line-model';

/** Teto de lançamentos lidos para a régua; um dia nunca chega perto disso. */
const DAY_ENTRY_LIMIT = 100;

/**
 * Lançamentos de tempo do usuário no dia. A grade do Timesheet carrega a semana
 * inteira por páginas; a Home só precisa de hoje, então é uma consulta só.
 */
export function dayEntriesQuery(wsId: string, day: Date) {
  const { from, to } = dayRange(day);
  const key = from.slice(0, 10);

  return queryOptions({
    queryKey: queryKeys.dayEntries(wsId, key),
    queryFn: async (): Promise<TimeEntry[]> =>
      unwrap(
        await api.GET('/api/v1/workspaces/{wsId}/time/entries', {
          params: { path: { wsId }, query: { from, to, limit: DAY_ENTRY_LIMIT } },
        }),
      ).items as TimeEntry[],
    staleTime: 60_000,
  });
}
