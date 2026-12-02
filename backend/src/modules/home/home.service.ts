import { Injectable } from '@nestjs/common';
import { PlannerResult, PlannerService } from '../calendar/planner.service';
import { FavoritesService, RecentItemView } from '../favorites/favorites.service';
import { EffectiveStatuses } from '../hierarchy/status-sets.service';
import { ListsService } from '../hierarchy/lists.service';
import { permissionContextFrom } from '../hierarchy/permission.service';
import { MyTasksResult, TaskQueryService } from '../tasks/task-query.service';
import { TimeEntriesService } from '../time/time-entries.service';
import { WorkloadResult, WorkloadService } from '../time/workload.service';
import { MembersService } from '../workspaces/members.service';
import { WorkspaceMemberDocument } from '../workspaces/schemas/workspace-member.schema';
import { RequestMembership, workspaceObjectId } from '../workspaces/workspace-context';
import { hasRoleAtLeast } from '../workspaces/workspace-roles';
import { CursorPage } from '../../common/pagination/cursor';
import { TimeEntryDocument } from '../time/schemas/time-entry.schema';
import { HomeQueryDto } from './dto/home.dto';
import { Types } from 'mongoose';
import { PermissionContext } from '../hierarchy/permission.service';

/** Teto dos lançamentos do dia; um dia nunca chega perto disso. */
const DAY_ENTRY_LIMIT = 100;

/** Mesmo teto que a tela pedia na rota de membros. */
const MEMBER_LIMIT = 100;

/** Statuses que valem para uma List das tarefas da Home. */
export interface HomeListStatuses extends EffectiveStatuses {
  listId: string;
}

export interface HomePayload {
  myTasks: MyTasksResult;
  /** Statuses das Lists que aparecem em Hoje e em A seguir. */
  statuses: HomeListStatuses[];
  recent: { items: RecentItemView[] };
  members: CursorPage<WorkspaceMemberDocument>;
  planner: PlannerResult;
  dayEntries: CursorPage<TimeEntryDocument>;
  /** Só para quem administra o workspace; `null` para o resto. */
  workload: WorkloadResult | null;
}

/**
 * Payload único da Home.
 *
 * Ficam de fora a árvore da sidebar e as contagens do Inbox: quem pede essas
 * duas é o layout do workspace, em toda tela, e elas já ficam no cache do
 * cliente — trazê-las aqui seria buscar o mesmo dado duas vezes ao abrir.
 *
 * A tela pedia nove consultas em paralelo ao abrir. Em host serverless que
 * dorme, essa rajada acorda várias instâncias ao mesmo tempo e cada uma paga um
 * cold start inteiro — era a maior fonte de CPU da API. Aqui os mesmos services
 * rodam juntos num processo só, sem nenhuma chamada HTTP interna.
 *
 * Nada de regra nova: cada campo é a resposta do mesmo service que a rota
 * dedicada usa, com a mesma permissão.
 */
@Injectable()
export class HomeService {
  constructor(
    private readonly tasks: TaskQueryService,
    private readonly lists: ListsService,
    private readonly favorites: FavoritesService,
    private readonly members: MembersService,
    private readonly planner: PlannerService,
    private readonly entries: TimeEntriesService,
    private readonly workload: WorkloadService,
  ) {}

  async home(
    membership: RequestMembership,
    timezone: string,
    workspaceTimezone: string,
    query: HomeQueryDto,
  ): Promise<HomePayload> {
    const ctx = permissionContextFrom(membership);
    const wsId = workspaceObjectId(membership);
    // Mesma regra da tela: a carga do time é painel de quem administra.
    const wantsWorkload =
      hasRoleAtLeast(membership.role, 'admin') && Boolean(query.weekFrom) && Boolean(query.weekTo);

    const [myTasks, recent, members, planner, dayEntries, workload] = await Promise.all([
      this.tasks.myTasks(ctx, timezone),
      this.favorites.recent(ctx),
      this.members.list(wsId, { limit: MEMBER_LIMIT }),
      this.planner.planner(ctx, { from: query.from, to: query.to }),
      this.entries.list(ctx, { from: query.from, to: query.to, limit: DAY_ENTRY_LIMIT }),
      wantsWorkload
        ? this.workload.workload(ctx, workspaceTimezone, {
            from: query.weekFrom as string,
            to: query.weekTo as string,
            metric: 'hours',
            location: 'everything',
          })
        : Promise.resolve(null),
    ]);

    // Depois das outras, porque as Lists saem das tarefas. A tela pedia uma
    // requisição por List para desenhar o círculo de concluir.
    const statuses = await this.listStatuses(ctx, myTasks);

    return { myTasks, statuses, recent, members, planner, dayEntries, workload };
  }

  /** Uma entrada por List das tarefas, sem repetir. */
  private async listStatuses(
    ctx: PermissionContext,
    myTasks: MyTasksResult,
  ): Promise<HomeListStatuses[]> {
    const listIds = new Set<string>();

    for (const tasks of Object.values(myTasks.sections)) {
      for (const task of tasks) {
        for (const listId of task.listIds) {
          listIds.add(String(listId));
        }
      }
    }

    return Promise.all(
      [...listIds].map(async (listId) => ({
        listId,
        ...(await this.lists.statuses(ctx, new Types.ObjectId(listId))),
      })),
    );
  }
}
