import { HttpException, Injectable, Logger } from '@nestjs/common';
import { safeTimeZone, startOfZonedDay } from '../../common/utils/timezone';
import { ListDocument } from '../hierarchy/schemas/list.schema';
import { PermissionContext } from '../hierarchy/permission.service';
import { TaskQueryDto } from '../tasks/dto/task-query.dto';
import { TaskDocument } from '../tasks/schemas/task.schema';
import { isOverdue } from '../tasks/task-grouping';
import { TaskQueryService } from '../tasks/task-query.service';
import { TasksService } from '../tasks/tasks.service';
import { contextText } from './ai-context';
import { MAX_CONTEXT_MESSAGE_CHARS, AiToolName } from './ai-fields';
import { AiLookupService } from './ai-lookup.service';
import { AiToolCall } from './ai-provider';
import { argLimit, argObject, argText, taskSummary } from './ai-tool-shapes';
import { AiWriteToolsService } from './ai-write-tools.service';

const CLOSED_GROUPS = ['done', 'closed'];

/** How much of the history of a member the count covers. */
const TASK_SCOPES = ['open', 'overdue', 'all'] as const;
type TaskScope = (typeof TASK_SCOPES)[number];

/**
 * Runs the tools of the assistant with the permission context of the requester.
 * A tool that cannot see the resource answers with an error code instead of
 * leaking its existence, exactly like the HTTP endpoints; a tool that writes goes
 * through the same service the HTTP route uses, so it also writes only where the
 * requester could write by hand.
 */
@Injectable()
export class AiToolsService {
  private readonly logger = new Logger(AiToolsService.name);

  constructor(
    private readonly tasks: TasksService,
    private readonly queries: TaskQueryService,
    private readonly lookup: AiLookupService,
    private readonly writes: AiWriteToolsService,
  ) {}

  async run(
    ctx: PermissionContext,
    timeZone: string,
    call: AiToolCall,
  ): Promise<Record<string, unknown>> {
    const args = argObject(call.arguments);

    try {
      return await this.dispatch(ctx, timeZone, call.name as AiToolName, args);
    } catch (error) {
      if (error instanceof HttpException) {
        const payload = error.getResponse();
        const record =
          typeof payload === 'object' && payload !== null
            ? (payload as Record<string, unknown>)
            : {};

        // The message explains what to fix (a name that matched nobody, a status
        // that does not exist), so the model can try again instead of giving up.
        return {
          error: String(record.code ?? 'ERROR'),
          ...(typeof record.message === 'string' ? { message: record.message } : {}),
        };
      }

      this.logger.error(
        `Falha na ferramenta ${call.name}.`,
        error instanceof Error ? error.stack : String(error),
      );

      return { error: 'TOOL_FAILED' };
    }
  }

  private dispatch(
    ctx: PermissionContext,
    timeZone: string,
    name: AiToolName | string,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    switch (name) {
      case 'search_tasks':
        return this.searchTasks(ctx, timeZone, args);
      case 'get_task':
        return this.getTask(ctx, args);
      case 'list_overdue':
        return this.listOverdue(ctx, timeZone, args);
      case 'list_unassigned':
        return this.listUnassigned(ctx, args);
      case 'summarize_list':
        return this.summarizeList(ctx, timeZone, args);
      case 'my_tasks':
        return this.myTasks(ctx, timeZone);
      case 'member_tasks':
        return this.memberTasks(ctx, timeZone, args);
      case 'workload':
        return this.workload(ctx, timeZone, args);
      case 'list_members':
        return this.listMembers(ctx);
      case 'list_lists':
        return this.listLists(ctx, args);
      case 'list_statuses':
        return this.listStatuses(ctx, args);
      case 'create_task':
        return this.writes.createTask(ctx, args);
      case 'update_task':
        return this.writes.updateTask(ctx, args);
      case 'assign_task':
        return this.writes.assignTask(ctx, args);
      case 'move_task':
        return this.writes.moveTask(ctx, args);
      case 'comment_task':
        return this.writes.commentTask(ctx, args);
      case 'create_list':
        return this.writes.createList(ctx, args);
      default:
        return Promise.resolve({ error: 'UNKNOWN_TOOL' });
    }
  }

  private async searchTasks(
    ctx: PermissionContext,
    timeZone: string,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const q = argText(args.query);

    if (!q) {
      return { error: 'MISSING_QUERY' };
    }

    const tasks = await this.page(ctx, timeZone, {
      location: 'everything',
      q,
      includeSubtasks: true,
      limit: argLimit(args.limit),
    });

    return { items: tasks.map((task) => taskSummary(task)) };
  }

  private async getTask(
    ctx: PermissionContext,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const idOrCustomId = argText(args.idOrCustomId) ?? argText(args.task);

    if (!idOrCustomId) {
      return { error: 'MISSING_TASK' };
    }

    const task = await this.tasks.get(ctx, idOrCustomId);

    return {
      ...taskSummary(task),
      descriptionText: contextText(task.descriptionText ?? '', MAX_CONTEXT_MESSAGE_CHARS),
      estimateMinutes: task.estimateMinutes,
      points: task.points,
      startAt: task.startAt?.toISOString() ?? null,
      closedAt: task.closedAt?.toISOString() ?? null,
    };
  }

  private async listOverdue(
    ctx: PermissionContext,
    timeZone: string,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const listId = argText(args.listId);
    const tasks = await this.page(ctx, timeZone, {
      location: listId ? 'list' : 'everything',
      locationId: listId,
      dueTo: startOfZonedDay(new Date(), safeTimeZone(timeZone)).toISOString(),
      includeSubtasks: true,
      sortBy: 'dueAt',
      limit: argLimit(args.limit),
    });

    return { items: tasks.map((task) => taskSummary(task)) };
  }

  /** Open tasks nobody owns: the queue the assistant is asked to distribute. */
  private async listUnassigned(
    ctx: PermissionContext,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const listRef = argText(args.list) ?? argText(args.listId);
    const list = listRef ? await this.lookup.requireList(ctx, listRef, 'view') : null;
    const tasks = await this.queries.queryAll(ctx, {
      location: list ? 'list' : 'everything',
      locationId: list ? String(list._id) : undefined,
      includeSubtasks: true,
      sortBy: 'dueAt',
    } as TaskQueryDto);
    const open = tasks.filter((task) => task.assigneeIds.length === 0);
    const limit = argLimit(args.limit);

    return {
      total: open.length,
      items: open.slice(0, limit).map((task) => taskSummary(task)),
    };
  }

  private async summarizeList(
    ctx: PermissionContext,
    timeZone: string,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const listRef = argText(args.listId) ?? argText(args.list);

    if (!listRef) {
      return { error: 'LIST_NOT_FOUND' };
    }

    const list = await this.lookup.requireList(ctx, listRef, 'view');
    const tasks = await this.queries.queryAll(ctx, {
      location: 'list',
      locationId: String(list._id),
      includeSubtasks: true,
      includeClosed: true,
    } as TaskQueryDto);
    const now = new Date();
    const byStatusGroup: Record<string, number> = {};

    for (const task of tasks) {
      byStatusGroup[task.statusGroup] = (byStatusGroup[task.statusGroup] ?? 0) + 1;
    }

    const open = tasks.filter((task) => !CLOSED_GROUPS.includes(task.statusGroup));

    return {
      list: { id: String(list._id), name: contextText(list.name, 200) },
      total: tasks.length,
      open: open.length,
      overdue: open.filter((task) => isOverdue(task, now, safeTimeZone(timeZone))).length,
      unassigned: open.filter((task) => task.assigneeIds.length === 0).length,
      byStatusGroup,
      nextDue: open
        .filter((task) => task.dueAt !== null)
        .sort((one, other) => (one.dueAt?.getTime() ?? 0) - (other.dueAt?.getTime() ?? 0))
        .slice(0, 5)
        .map((task) => taskSummary(task)),
    };
  }

  private async myTasks(
    ctx: PermissionContext,
    timeZone: string,
  ): Promise<Record<string, unknown>> {
    const result = await this.queries.myTasks(ctx, timeZone);

    return {
      timezone: result.timezone,
      sections: Object.fromEntries(
        Object.entries(result.sections).map(([section, tasks]) => [
          section,
          { total: tasks.length, items: tasks.slice(0, 5).map((task) => taskSummary(task)) },
        ]),
      ),
    };
  }

  /**
   * Tasks of one member across the whole workspace, which is the question the
   * assistant could not answer before: there is no HTTP route that counts the
   * tasks of somebody else, so the tool does the counting over what the requester
   * is allowed to see.
   */
  private async memberTasks(
    ctx: PermissionContext,
    timeZone: string,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const ref = argText(args.member) ?? argText(args.assignee) ?? argText(args.user);

    if (!ref) {
      return { error: 'MISSING_MEMBER' };
    }

    const resolved = await this.lookup.resolveUsers(ctx, [ref]);

    if (resolved.userIds.length === 0) {
      return {
        error: 'MEMBER_NOT_FOUND',
        message: `Nenhum membro ativo com o nome ou e-mail "${ref}".`,
      };
    }

    const scope = this.scope(args.scope);
    const list = await this.optionalList(ctx, args);
    const tasks = await this.queries.queryAll(ctx, {
      ...this.location(list),
      assigneeIds: resolved.userIds,
      includeSubtasks: true,
      includeClosed: scope === 'all',
      sortBy: 'dueAt',
    } as TaskQueryDto);
    const now = new Date();
    const selected =
      scope === 'overdue' ? tasks.filter((task) => this.overdue(task, now, timeZone)) : tasks;
    const byStatusGroup: Record<string, number> = {};
    const byList = new Map<string, number>();

    for (const task of selected) {
      byStatusGroup[task.statusGroup] = (byStatusGroup[task.statusGroup] ?? 0) + 1;
      byList.set(String(task.listId), (byList.get(String(task.listId)) ?? 0) + 1);
    }

    return {
      member: await this.memberCard(ctx, resolved.userIds[0]),
      scope,
      ...(list ? { list: this.lookup.listSummary(list) } : {}),
      total: selected.length,
      overdue: selected.filter((task) => this.overdue(task, now, timeZone)).length,
      byStatusGroup,
      byList: await this.namedCounts(ctx, byList),
      items: selected.slice(0, argLimit(args.limit)).map((task) => taskSummary(task)),
    };
  }

  /** Open tasks per member, so "quem está sobrecarregado" has an answer. */
  private async workload(
    ctx: PermissionContext,
    timeZone: string,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const list = await this.optionalList(ctx, args);
    const tasks = await this.queries.queryAll(ctx, {
      ...this.location(list),
      includeSubtasks: true,
      sortBy: 'dueAt',
    } as TaskQueryDto);
    const members = await this.lookup.memberList(ctx);
    const rows = new Map(
      members.map((member) => [
        member.userId,
        { userId: member.userId, name: member.name, open: 0, overdue: 0 },
      ]),
    );
    const now = new Date();
    let unassigned = 0;

    for (const task of tasks) {
      if (task.assigneeIds.length === 0) {
        unassigned += 1;
        continue;
      }

      for (const assigneeId of task.assigneeIds.map(String)) {
        const row = rows.get(assigneeId);

        if (row) {
          row.open += 1;
          row.overdue += this.overdue(task, now, timeZone) ? 1 : 0;
        }
      }
    }

    return {
      ...(list ? { list: this.lookup.listSummary(list) } : {}),
      openTotal: tasks.length,
      unassigned,
      members: [...rows.values()].sort((one, other) => other.open - one.open),
    };
  }

  private async memberCard(
    ctx: PermissionContext,
    userId: string,
  ): Promise<Record<string, unknown>> {
    const found = (await this.lookup.memberList(ctx)).find((member) => member.userId === userId);

    return { userId, name: found?.name ?? '', email: found?.email ?? '' };
  }

  /** Turns a count keyed by List id into something the model can read out loud. */
  private async namedCounts(
    ctx: PermissionContext,
    counts: Map<string, number>,
  ): Promise<Record<string, unknown>[]> {
    if (counts.size === 0) {
      return [];
    }

    const names = new Map(
      (await this.lookup.listSummaries(ctx)).map((list) => [list.id, list.name]),
    );

    return [...counts.entries()]
      .sort((one, other) => other[1] - one[1])
      .map(([listId, total]) => ({ listId, name: names.get(listId) ?? '', total }));
  }

  private async optionalList(
    ctx: PermissionContext,
    args: Record<string, unknown>,
  ): Promise<ListDocument | null> {
    const ref = argText(args.list) ?? argText(args.listId);

    return ref ? this.lookup.requireList(ctx, ref, 'view') : null;
  }

  private location(list: ListDocument | null): Partial<TaskQueryDto> {
    return list
      ? { location: 'list', locationId: String(list._id) }
      : { location: 'everything', locationId: undefined };
  }

  private scope(value: unknown): TaskScope {
    const text = argText(value);

    return TASK_SCOPES.includes(text as TaskScope) ? (text as TaskScope) : 'open';
  }

  private overdue(task: TaskDocument, now: Date, timeZone: string): boolean {
    return (
      isOverdue(task, now, safeTimeZone(timeZone)) && !CLOSED_GROUPS.includes(task.statusGroup)
    );
  }

  private async listMembers(ctx: PermissionContext): Promise<Record<string, unknown>> {
    return { items: await this.lookup.memberList(ctx) };
  }

  private async listLists(
    ctx: PermissionContext,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    return { items: await this.lookup.listSummaries(ctx, argText(args.query)) };
  }

  private async listStatuses(
    ctx: PermissionContext,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const listRef = argText(args.listId) ?? argText(args.list);

    if (!listRef) {
      return { error: 'LIST_NOT_FOUND' };
    }

    const list = await this.lookup.requireList(ctx, listRef, 'view');

    return { listId: String(list._id), items: await this.lookup.statuses(list) };
  }

  /** The query service answers a page of documents when nothing is grouped. */
  private page(
    ctx: PermissionContext,
    _timeZone: string,
    query: Partial<TaskQueryDto>,
  ): Promise<TaskDocument[]> {
    return this.queries.pageDocuments(ctx, query as TaskQueryDto);
  }
}
