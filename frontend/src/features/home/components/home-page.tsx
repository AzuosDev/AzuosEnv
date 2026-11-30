import {
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useMemo } from 'react';
import { errorMessage } from '@/api/errors';
import { queryKeys } from '@/api/keys';
import type { EffectiveStatus, MyTasksResult, UpdateTaskInput } from '@/api/types';
import { toast } from '@/components/ui/toast';
import { FormAlert } from '@/features/auth/components/field';
import { useSession } from '@/features/auth/session';
import { inboxQuery, myTasksQuery } from '@/features/inbox/api';
import { plannerQuery } from '@/features/planner/api';
import { recentQuery } from '@/features/favorites/api';
import { canAdmin } from '@/features/settings/roles';
import { membersQuery, workspaceQuery } from '@/features/settings/api';
import { inboxCountsQuery, treeQuery } from '@/features/shell/api';
import { findLocation } from '@/features/shell/tree-path';
import { listStatusesQuery, updateTask } from '@/features/tasks/api';
import { useTimer } from '@/features/tasks/hooks/use-timer';
import { locationActivityQuery, workloadQuery } from '@/features/views/views-data-api';
import { waConversationsQuery } from '@/features/whatsapp/api';
import { useWaAccess } from '@/features/whatsapp/hooks/use-wa-access';
import { currentWeekStart, weekDayKeys } from '@/features/timesheets/week';
import { dayEntriesQuery } from '../api';
import { buildDayLine, dayRange, formatHourLabel } from '../day-line-model';
import {
  groupListIds,
  hiddenCount,
  homeCounts,
  homeGroups,
  nextHidden,
  nextTasks,
} from '../home-model';
import { DayLine } from './day-line';
import { FirstRun } from './first-run';
import { HomeHeader } from './home-header';
import { AgendaPanel, InboxPanel, ResumePanel } from './side-panels';
import { TeamPulse } from './team-pulse';
import { NextPanel, TodayPanel } from './today-panel';
import { WhatsappStrip } from './whatsapp-strip';

/** Quantas entradas do Inbox a Home mostra antes de mandar para a tela cheia. */
const INBOX_PREVIEW = 3;

/**
 * Quantos recentes entram em "Continuar". A API devolve 20, mas a coluna é
 * para retomar o que estava aberto agora, não para folhear o histórico: com a
 * lista inteira ela estica a página e empurra as faixas de baixo.
 */
const RESUME_LIMIT = 4;

/** Quantas linhas do feed "Ao vivo" cabem no painel do pulso. */
const ACTIVITY_PREVIEW = 5;

const NO_STATUSES: EffectiveStatus[] = [];

/**
 * Home do workspace: o painel de partida do dia. Cada bloco tem a própria
 * consulta e o próprio esqueleto, então nada bloqueia a primeira pintura, e o
 * papel de quem abriu decide o que entra na tela.
 */
export function HomePage({ wsId }: { wsId: string }) {
  const queryClient = useQueryClient();
  const session = useSession();
  // Uma referência de tempo por render: a régua, a agenda e a fila contam a
  // partir do mesmo instante.
  const now = useMemo(() => new Date(), []);

  const workspace = useQuery(workspaceQuery(wsId));
  const tree = useQuery(treeQuery(wsId));
  const mine = useQuery(myTasksQuery(wsId));
  const counts = useQuery(inboxCountsQuery(wsId));
  const recent = useQuery(recentQuery(wsId));
  const members = useQuery(membersQuery(wsId));
  const { running, start, stop } = useTimer(wsId);

  const range = useMemo(() => dayRange(now), [now]);
  const planner = useQuery(plannerQuery(wsId, range.from, range.to));
  const entries = useQuery(dayEntriesQuery(wsId, now));

  const inbox = useInfiniteQuery(inboxQuery(wsId, 'primary'));

  const admin = workspace.data ? canAdmin(workspace.data.role) : false;
  const week = useMemo(() => {
    const start = currentWeekStart(now);
    const days = weekDayKeys(start);

    return { from: start, to: days[days.length - 1] ?? start };
  }, [now]);
  const workload = useQuery({
    ...workloadQuery(wsId, {
      from: week.from,
      to: week.to,
      metric: 'hours',
      location: 'everything',
      locationId: '',
    }),
    enabled: admin,
  });
  const activity = useInfiniteQuery({
    ...locationActivityQuery(wsId, { location: 'everything', locationId: '' }),
    enabled: admin,
  });

  const wa = useWaAccess(wsId);
  const queue = useInfiniteQuery({
    ...waConversationsQuery(wsId, { filter: 'waiting' }),
    enabled: wa.level !== null,
  });

  const groups = useMemo(
    () => homeGroups(mine.data?.sections, running?.taskId ?? null),
    [mine.data, running],
  );
  const hidden = useMemo(
    () => hiddenCount(mine.data?.sections, groups, running?.taskId ?? null),
    [groups, mine.data, running],
  );
  const coming = useMemo(
    () => nextTasks(mine.data?.sections, running?.taskId ?? null),
    [mine.data, running],
  );
  const comingHidden = useMemo(
    () => nextHidden(mine.data?.sections, coming, running?.taskId ?? null),
    [coming, mine.data, running],
  );
  const listIds = useMemo(() => groupListIds(groups, coming), [coming, groups]);
  const statusQueries = useQueries({
    queries: listIds.map((listId) => listStatusesQuery(wsId, listId)),
  });
  const statusesByList = useMemo(() => {
    const map = new Map<string, EffectiveStatus[]>();

    listIds.forEach((listId, index) => {
      map.set(listId, statusQueries[index]?.data?.statuses ?? NO_STATUSES);
    });

    return map;
  }, [listIds, statusQueries]);
  const listNames = useMemo(() => {
    const map = new Map<string, string>();

    for (const listId of listIds) {
      const location = findLocation(tree.data, 'list', listId);

      if (location) {
        map.set(listId, location.name);
      }
    }

    return map;
  }, [listIds, tree.data]);

  const dayLine = useMemo(
    () =>
      buildDayLine({
        day: now,
        now,
        events: planner.data?.events ?? [],
        dueTasks: planner.data?.dueTasks ?? [],
        entries: entries.data ?? [],
      }),
    [entries.data, now, planner.data],
  );

  // Concluir é a única escrita da Home, e ela tira a linha do dia na hora: a
  // tarefa fechada deixa de ser "hoje".
  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateTaskInput }) => updateTask(wsId, id, body),
    onMutate: ({ id }) => {
      const key = queryKeys.myTasks(wsId);
      const snapshot = queryClient.getQueryData<MyTasksResult>(key);

      queryClient.setQueryData<MyTasksResult>(key, (current) =>
        current
          ? {
              ...current,
              sections: Object.fromEntries(
                Object.entries(current.sections).map(([bucket, items]) => [
                  bucket,
                  items.filter((item) => item.id !== id),
                ]),
              ) as MyTasksResult['sections'],
            }
          : current,
      );

      return snapshot;
    },
    onError: (error, _variables, snapshot) => {
      if (snapshot) {
        queryClient.setQueryData(queryKeys.myTasks(wsId), snapshot);
      }

      toast.error(errorMessage(error));
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.myTasks(wsId) });
      void queryClient.invalidateQueries({ queryKey: ['workspaces', wsId, 'tasks'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.tree(wsId) });
      toast.success('Tarefa concluída.');
    },
  });

  const empty = tree.data !== undefined && tree.data.spaces.length === 0;
  const name = session?.name ?? 'por aqui';

  if (empty) {
    return (
      <div className="mx-auto flex w-full min-w-0 max-w-[1320px] flex-col gap-5 px-4 pb-10 pt-5 md:px-6">
        <FirstRun
          wsId={wsId}
          name={name}
          hasTeam={(members.data?.length ?? 0) > 1}
          hasWhatsapp={wa.level !== null}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1320px] flex-col gap-4 px-4 pb-10 pt-5 md:px-6">
      {mine.isError ? <FormAlert>{errorMessage(mine.error)}</FormAlert> : null}

      <HomeHeader
        wsId={wsId}
        name={name}
        counts={homeCounts(mine.data?.sections, counts.data, running !== null)}
        now={now}
      />

      <DayLine
        wsId={wsId}
        data={dayLine}
        loading={planner.isPending || entries.isPending}
        nowLabel={formatHourLabel(now)}
      />

      <div className="flex min-w-0 flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[999_1_480px] flex-col gap-4">
          <TodayPanel
            wsId={wsId}
            groups={groups}
            loading={mine.isPending}
            statusesByList={statusesByList}
            listNames={listNames}
            runningTaskId={running?.taskId ?? null}
            hidden={hidden}
            onPatch={(task, body) => {
              patch.mutate({ id: task.id, body });
            }}
            onToggleTimer={(task) => {
              if (running?.taskId === task.id) {
                stop();
              } else {
                start(task.id);
              }
            }}
          />

          <NextPanel
            wsId={wsId}
            tasks={coming}
            loading={mine.isPending}
            statusesByList={statusesByList}
            listNames={listNames}
            hidden={comingHidden}
            onPatch={(task, body) => {
              patch.mutate({ id: task.id, body });
            }}
            onToggleTimer={(task) => {
              if (running?.taskId === task.id) {
                stop();
              } else {
                start(task.id);
              }
            }}
          />
        </div>

        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-4 xl:max-w-[360px]">
          <ResumePanel
            wsId={wsId}
            items={(recent.data ?? []).slice(0, RESUME_LIMIT)}
            loading={recent.isPending}
          />
          <AgendaPanel
            wsId={wsId}
            events={dayLine.events}
            nowPct={dayLine.nowPct}
            loading={planner.isPending}
          />
          <InboxPanel
            wsId={wsId}
            items={(inbox.data?.pages[0]?.items ?? []).slice(0, INBOX_PREVIEW)}
            unread={(counts.data?.primary ?? 0) + (counts.data?.other ?? 0)}
            loading={inbox.isPending}
          />
        </div>
      </div>

      {wa.level === null ? null : (
        <WhatsappStrip wsId={wsId} conversations={queue.data?.pages[0]?.items ?? []} now={now} />
      )}

      {admin ? (
        <TeamPulse
          wsId={wsId}
          workload={workload.data}
          activity={(activity.data?.pages[0]?.items ?? []).slice(0, ACTIVITY_PREVIEW)}
          members={members.data ?? []}
          loading={workload.isPending || activity.isPending}
        />
      ) : null}
    </div>
  );
}
