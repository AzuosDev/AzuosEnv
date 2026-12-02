import { queryOptions } from '@tanstack/react-query';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { queryKeys } from '@/api/keys';
import type {
  EffectiveStatus,
  MyTasksResult,
  PlannerResult,
  RecentItem,
  TimeEntry,
  WorkloadResult,
  WorkspaceMemberItem,
} from '@/api/types';
import { currentWeekStart, weekDayKeys } from '@/features/timesheets/week';
import { dayRange } from './day-line-model';

/** A Home fica aberta o dia todo; cinco minutos sem repetir a consulta. */
const HOME_STALE_MS = 5 * 60_000;

/** O que a Home pinta de primeira, já desembrulhado para os painéis. */
export interface HomeData {
  myTasks: MyTasksResult;
  /** Statuses por List das tarefas mostradas; antes era uma consulta por List. */
  statusesByList: Map<string, EffectiveStatus[]>;
  recent: RecentItem[];
  members: WorkspaceMemberItem[];
  planner: PlannerResult;
  dayEntries: TimeEntry[];
  /** Só chega para quem administra o workspace. */
  workload: WorkloadResult | null;
}

/** Vínculo sem usuário (conta apagada direto no banco) não vai para a tela. */
function hasUser(item: WorkspaceMemberItem): boolean {
  return (item.userId as WorkspaceMemberItem['userId'] | null) !== null;
}

/** Semana corrente, o recorte da carga do time. */
function weekOf(day: Date): { from: string; to: string } {
  const from = currentWeekStart(day);
  const days = weekDayKeys(from);

  return { from, to: days[days.length - 1] ?? from };
}

/**
 * Tudo que a Home mostra numa requisição só.
 *
 * Antes eram sete consultas disparadas juntas ao abrir a tela. A API roda em
 * serverless e dorme: a rajada acordava várias instâncias ao mesmo tempo e cada
 * uma pagava um cold start inteiro. O backend monta o mesmo conteúdo num
 * processo só, com os mesmos serviços e as mesmas permissões.
 */
export function homeQuery(wsId: string, day: Date) {
  const { from, to } = dayRange(day);
  const week = weekOf(day);

  return queryOptions({
    queryKey: queryKeys.home(wsId, from.slice(0, 10)),
    queryFn: async (): Promise<HomeData> => {
      const payload = unwrap(
        await api.GET('/api/v1/workspaces/{wsId}/home', {
          params: { path: { wsId }, query: { from, to, weekFrom: week.from, weekTo: week.to } },
        }),
      );

      return {
        myTasks: payload.myTasks as MyTasksResult,
        statusesByList: new Map(
          payload.statuses.map((entry) => [entry.listId, entry.statuses as EffectiveStatus[]]),
        ),
        recent: payload.recent.items as RecentItem[],
        members: (payload.members.items as WorkspaceMemberItem[]).filter(hasUser),
        planner: payload.planner as PlannerResult,
        dayEntries: payload.dayEntries.items as TimeEntry[],
        workload: (payload.workload ?? null) as WorkloadResult | null,
      };
    },
    staleTime: HOME_STALE_MS,
  });
}
